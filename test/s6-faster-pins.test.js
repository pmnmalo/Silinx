// The Spartan-6's critical connections on their LUTs' faster pins after nextpnr's routing (#10332: fpga/s6/faster-pins.js), on
// designs nextpnr placed and routed on the Nexys3's XC6SLX16 (test/s6-lib.mjs): the period by the whole analysis of the
// design written and read back; the routing's rules; every LUT the same function of the same nets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fasterPinsS6 } from '../packages/silinx-fpga/src/fpga/s6/faster-pins.js';
import { bitstreamS6, knownPipS6 } from '../packages/silinx-fpga/src/fpga/s6/bitgen.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { placedXdlS6 } from '../packages/silinx-fpga/src/fpga/s6/xdl.js';
import { checkRoutingS6 } from '../packages/silinx-fpga/src/fpga/s6/route-check.js';
import { CLASSES6, analyzeTimingS6, nodeType, nodeWire, pathCounts, speedModelS6, wireClass6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { routeBound } from '../packages/silinx-fpga/src/fpga/s6/route-bound.js';
import { routingResources } from '../packages/silinx-fpga/src/fpga/s6/route-nets.js';
import { columnDelay } from '../packages/silinx-fpga/src/fpga/s6/wire-columns.js';
import { netTree, treePath } from '../packages/silinx-fpga/src/fpga/timing.js';
import { periodBoundsS6 } from '../packages/silinx-fpga/src/fpga/s6/timing-bounds.js';
import { parseXdl, writeXdl, evalLut } from '../packages/silinx-fpga/src/xdl.js';
import { s6Device, s6Example, s6Phys, s6Verilog, s6PlaceNextpnr, s6RouteNextpnr, NEXYS3_SW, NEXYS3_LD } from './s6-lib.mjs';

const LX16 = 'xc6slx16csg324-3';
const { device } = s6Device(LX16), db = loadBitDbS6(LX16), known = knownPipS6(device, db);
const again = x => parseXdl(writeXdl(x));

async function routed(d) {
  const x = placedXdlS6(d.nl, d.packed, d.phys, await s6PlaceNextpnr(d, LX16), { part: LX16, device });
  return again(await s6RouteNextpnr(x, LX16));
}

/** A design's LUTs as functions of their nets: Map 'instance LUT' -> (net -> 0 / 1) => 0 / 1 (a power net's constant; a pin with no net high). */
function lutFunctions(x) {
  const netAt = new Map(), power = new Map(x.nets.filter(n => /^(vcc|power|gnd|ground)$/i.test(n.type || '')).map(n => [n.name, /^(vcc|power)$/i.test(n.type) ? 1 : 0]));
  for (const n of x.nets) for (const p of n.inpins) netAt.set(`${p.inst} ${p.pin}`, n.name);
  const out = new Map();
  for (const i of x.insts) for (const c of i.cfg || []) {
    if (!/^[A-D][56]LUT$/.test(c.attr) || !/^#LUT:/.test(c.value)) continue;
    const nets = [1, 2, 3, 4, 5, 6].map(k => netAt.get(`${i.name} ${c.attr[0]}${k}`));
    out.set(`${i.name} ${c.attr}`, val => (evalLut(c.value.slice(5), Object.fromEntries(nets.map((n, k) => [`A${k + 1}`, n === undefined ? 1 : power.get(n) ?? val(n)]))) ? 1 : 0));
  }
  return out;
}

/** What must hold of a design with its connections moved, against the one given. */
function same(x, out) {
  assert.deepEqual(checkRoutingS6(out, device).problems, []);
  // the same nets, from the same pins to the same LUTs and pins
  const ends = d => d.nets.map(n => [n.name, n.outpins.map(p => `${p.inst} ${p.pin}`), n.inpins.map(p => `${p.inst} ${p.pin.replace(/^([A-D])[1-6]$/, '$1')}`).sort()]);
  assert.deepEqual(ends(out), ends(x));
  assert.deepEqual(out.insts.map(i => [i.name, i.site, i.type]), x.insts.map(i => [i.name, i.site, i.type]));
  // every LUT the same function of its nets (values by a fixed sequence, the same for both)
  const a = lutFunctions(x), b = lutFunctions(out);
  assert.deepEqual([...b.keys()], [...a.keys()]);
  let seed = 1;
  for (let t = 0; t < 64; t++) {
    const v = new Map(), val = n => v.get(n) ?? v.set(n, (seed = (seed * 1103515245 + 12345) % 2147483648) >> 16 & 1).get(n);
    for (const [k, f] of a) assert.equal(b.get(k)(val), f(val), k);
  }
}

test('an example\'s critical connections on faster pins: a shorter period, by the analysis of the design written and read back, not under its bound; legal, every LUT the same function of its nets, every feature in the bit database', { timeout: 300000 }, async () => {
  const x = await routed(await s6Example('blinky-fpga', 'nexys3')), text = writeXdl(x);
  const r = fasterPinsS6(x, device, { allow: known }), out = again(r.design);
  assert.equal(writeXdl(x), text, 'the design given is not changed');
  same(x, out);
  const was = analyzeTimingS6(x, device), now = analyzeTimingS6(out, device);
  assert.deepEqual([...r.before], was.clocks.map(c => [c.clock, c.period]));
  assert.deepEqual([...r.after].map(([c, p]) => [c, p.toFixed(6)]), now.clocks.map(c => [c.clock, c.period.toFixed(6)]));
  assert.ok(now.period < 0.95 * was.period, `${was.period.toFixed(3)} -> ${now.period.toFixed(3)} ns`);
  for (const b of periodBoundsS6(out, device, now)) assert.ok(now.clocks.find(c => c.clock === b.clock).period >= b.placement - 1e-6);
  assert.ok(r.moved > 0 && r.pins > 0 && r.pins <= r.moved);
  // (the pins that changed: a LUT's alone, and its equations with them)
  const cfg = d => new Map(d.insts.map(i => [i.name, JSON.stringify(i.cfg)]));
  const a = cfg(x), changed = [...cfg(out)].filter(([n, c]) => a.get(n) !== c);
  assert.ok(changed.length > 0);
  assert.equal(bitstreamS6(out, device, db, { name: 'top.ncd', crc: true, startupClk: 'Cclk' }).unknown.size, 0);
  // the same design, the same result
  assert.equal(writeXdl(fasterPinsS6(x, device, { allow: known }).design), writeXdl(r.design));
});

test('no path at a pad is made longer, no hold time shorter; the switches not allowed are not used: with none, the design as it is', { timeout: 300000 }, async () => {
  // (two clocks, the second on a switch's edge: a path between them; inputs and outputs through LUTs; O5 pairs of the adder)
  const nl = await s6Verilog(`module m(input clk, input clk2, input [5:0] d, output reg [3:0] y, output [3:0] z);
  reg [11:0] c = 0; reg [5:0] q = 0, e = 0;
  always @(posedge clk) begin c <= c + {6'b0, q ^ d}; q <= {q[4:0], ^c[11:3] ^ d[2]}; y <= {^c[5:0], &c[7:2], |(q & c[5:0]), c[11] ^ q[3]}; end
  always @(posedge clk2) e <= e + (q[5:0] ^ {e[0], e[5:1]});
  assign z = e[3:0] ^ {e[4], e[5], d[1:0]};
endmodule`);
  const ucf = [['clk', 'V10'], ['clk2', 'T8'], ...NEXYS3_SW.slice(0, 6).map((l, i) => [`d<${i}>`, l]), ...NEXYS3_LD.slice(0, 4).map((l, i) => [`y<${i}>`, l]), ...NEXYS3_LD.slice(4).map((l, i) => [`z<${i}>`, l])]
    .map(([n, l]) => `NET "${n}" LOC = "${l}" ;`).join('\n');
  const x = await routed(s6Phys(nl, ucf));
  const r = fasterPinsS6(x, device, { allow: known }), out = again(r.design);
  same(x, out);
  assert.ok(r.moved > 0);
  const was = analyzeTimingS6(x, device), now = analyzeTimingS6(out, device), eps = 1e-6;
  assert.equal(was.clocks.length, 2);
  for (const c of was.clocks) assert.ok(now.clocks.find(n => n.clock === c.clock).period <= c.period + eps, c.clock);
  assert.ok(was.cross.length > 0);
  was.cross.forEach((c, i) => assert.ok(now.cross[i].delay <= c.delay + eps, `${c.from} -> ${c.to}`));
  const longest = (list, key, ns) => { const m = new Map(); for (const p of list) m.set(key(p), Math.max(m.get(key(p)) ?? -Infinity, ns(p))); return m; };
  for (const [kind, key, ns] of [['inputs', p => `${p.pad} ${p.clock}`, p => p.setup], ['inputs', p => `${p.pad} ${p.clock}`, p => p.hold], ['outputs', p => `${p.pad} ${p.clock}`, p => p.delay], ['padToPad', p => `${p.from} ${p.to}`, p => p.delay], ['hold', p => p.clock, p => Math.max(0, -p.slack)]]) {
    const a = longest(was.pads[kind], key, ns), b = longest(now.pads[kind], key, ns);
    assert.ok(a.size > 0, kind);
    for (const [k, v] of b) assert.ok(v <= a.get(k) + eps, `${kind} ${k}: ${a.get(k)} -> ${v}`);
  }
  // no switch may be used
  const none = fasterPinsS6(x, device, { allow: () => false });
  assert.deepEqual([none.moved, none.pins, none.design === x], [0, 0, true]);
  assert.deepEqual([...none.after], [...none.before]);
});

test('LUTs whose pins have a meaning keep them: a RAM\'s, a shift register\'s; A6 under an O5; a path through a RAM\'s read made faster by the other LUTs on it', { timeout: 300000 }, async () => {
  const nl = await s6Verilog(`module m(input clk, input [7:0] d, output reg [7:0] y);
  reg [7:0] mem [0:31]; reg [4:0] a = 0; reg [15:0] s = 0; reg [7:0] t = 0;
  always @(posedge clk) begin a <= a + 5'd3; mem[a] <= d ^ t; s <= {s[14:0], t[0] ^ d[1]}; t <= mem[a ^ {t[1:0], 3'b0}] + {7'b0, s[15]}; y <= t ^ {8{s[15]}}; end
endmodule`);
  const x = await routed(s6Phys(nl, [['clk', 'V10'], ...NEXYS3_SW.map((l, i) => [`d<${i}>`, l]), ...NEXYS3_LD.map((l, i) => [`y<${i}>`, l])].map(([n, l]) => `NET "${n}" LOC = "${l}" ;`).join('\n')));
  const r = fasterPinsS6(x, device, { allow: known }), out = again(r.design);
  same(x, out);
  const value = (i, a) => { const v = i.cfg.find(c => c.attr === a)?.value; return v && v !== '#OFF' ? v : null; };
  const pinsOf = d => { const m = new Map(); for (const n of d.nets) for (const p of n.inpins) m.set(`${p.inst} ${p.pin}`, n.name); return m; };
  const a = pinsOf(x), b = pinsOf(out);
  let rams = 0, pairs = 0;
  for (const i of x.insts) for (const l of 'ABCD') {
    if (!/^SLICE/.test(i.type)) continue;
    if (value(i, `${l}6RAMMODE`) || value(i, `${l}5RAMMODE`)) { rams++; for (const k of '123456') assert.equal(b.get(`${i.name} ${l}${k}`), a.get(`${i.name} ${l}${k}`), `${i.name} ${l}${k}`); }
    else if (value(i, `${l}5LUT`)) { pairs++; assert.equal(b.get(`${i.name} ${l}6`), a.get(`${i.name} ${l}6`), `${i.name} ${l}6`); }
  }
  assert.ok(rams > 0 && pairs > 0, `${rams} RAMs, ${pairs} pairs`);
  // the slowest path reads a RAM (timed since #9905): the pins that changed on it are other LUTs'
  const was = analyzeTimingS6(x, device), insts = new Map(x.insts.map(i => [i.name, i])), into = was.clocks[0].path.filter(p => p.kind === 'net' && /^[A-D][1-6]$/.test(p.pin));
  const isRam = p => !!value(insts.get(p.inst), `${p.pin[0]}6RAMMODE`), other = into.filter(p => a.get(`${p.inst} ${p.pin}`) !== b.get(`${p.inst} ${p.pin}`));
  assert.ok(into.some(isRam), 'a RAM read on the slowest path');
  assert.ok(other.length > 0 && !other.some(isRam), other.map(p => `${p.inst} ${p.pin}`).join(', '));
  assert.ok(analyzeTimingS6(out, device).period < 0.95 * was.period);
  assert.ok(r.pins > 0);
});

test('a clock held by the least period inside a DSP48A1 (#10488), with no net in its slowest path: as it was, and the other clock faster', { timeout: 300000 }, async () => {
  const nl = await s6Verilog(`module m(input clk, input clk2, input [5:0] d, output reg [3:0] y, output reg [3:0] z);
  reg [15:0] a = 0; reg [11:0] c = 0; reg [5:0] q = 0; wire [47:0] p;
  always @(posedge clk) begin a <= {a[14:0], d[0]}; y <= p[31:28]; end
  // (from its DREG by the pre-adder, the multiplier and the sum to its PREG: 5.894 ns, longer than any path outside it)
  DSP48A1 #(.A0REG(0), .A1REG(1), .B0REG(0), .B1REG(0), .CREG(0), .DREG(1), .MREG(0), .PREG(1), .OPMODEREG(0), .CARRYINREG(0), .CARRYOUTREG(0), .CARRYINSEL("OPMODE5"), .RSTTYPE("SYNC"))
    u(.CLK(clk), .A({2'b0, a}), .B(18'b0), .C(48'b0), .D({2'b0, a}), .OPMODE(8'b00011101), .P(p), .PCIN(48'b0), .CARRYIN(1'b0),
      .CEA(1'b1), .CEB(1'b1), .CEC(1'b1), .CED(1'b1), .CEM(1'b1), .CEP(1'b1), .CEOPMODE(1'b1), .CECARRYIN(1'b1),
      .RSTA(1'b0), .RSTB(1'b0), .RSTC(1'b0), .RSTD(1'b0), .RSTM(1'b0), .RSTP(1'b0), .RSTOPMODE(1'b0), .RSTCARRYIN(1'b0));
  always @(posedge clk2) begin c <= c + {6'b0, q ^ d}; q <= {q[4:0], ^c[11:3] ^ d[2]}; z <= {^c[5:0], &c[7:2], |(q & c[5:0]), c[11] ^ q[3]}; end
endmodule`);
  const x = await routed(s6Phys(nl, [['clk', 'V10'], ['clk2', 'T8'], ...NEXYS3_SW.slice(0, 6).map((l, i) => [`d<${i}>`, l]), ...NEXYS3_LD.slice(0, 4).map((l, i) => [`y<${i}>`, l]), ...NEXYS3_LD.slice(4).map((l, i) => [`z<${i}>`, l])]
    .map(([n, l]) => `NET "${n}" LOC = "${l}" ;`).join('\n')));
  const was = analyzeTimingS6(x, device), nets = c => c.path.filter(p => p.kind === 'net').length, held = was.clocks.filter(c => !nets(c)), free = was.clocks.filter(nets);
  assert.deepEqual([held.length, free.length], [1, 1], JSON.stringify(was.clocks.map(c => [c.clock, c.period, nets(c)])));
  assert.ok(held[0].period > free[0].period, 'the clock with the limit is the slowest: the first looked at');
  const r = fasterPinsS6(x, device, { allow: known }), out = again(r.design), now = new Map(analyzeTimingS6(out, device).clocks.map(c => [c.clock, c.period]));
  same(x, out);
  assert.deepEqual([...r.before], was.clocks.map(c => [c.clock, c.period]));
  assert.equal(now.get(held[0].clock), held[0].period);
  assert.ok(r.moved > 0 && now.get(free[0].clock) < 0.95 * free[0].period, `${free[0].period} -> ${now.get(free[0].clock)}`);
});

/** The search's delay of every routed connection of the design it returns is the analysis's; how many pass over each kind of hard column. */
function delaysHold(r, model) {
  const insts = new Map(r.design.insts.map(i => [i.name, i])), over = { ram: 0, dsp: 0, clk: 0 }, node = q => device.sitePinNode(insts.get(q.inst).site, q.pin);
  const now = new Map(analyzeTimingS6(r.design, device, { model }).conns.map(c => [c.to, c.delay])), delays = r.delays();
  assert.ok(delays.size > 100 && delays.size > 0.9 * now.size, `${delays.size} of ${now.size} connections`);
  for (const [to, ns] of delays) assert.ok(Math.abs(now.get(to) - ns) < 1e-9, `${to}: ${ns} ns by the search, ${now.get(to)} by the analysis`);
  for (const n of r.design.nets) {
    const ends = n.inpins.filter(p => delays.has(`${p.inst}.${p.pin}`)), tree = ends.length ? netTree(n.pips, [node(n.outpins[0])], device) : null;
    for (const p of ends) for (const kind of new Set(pathCounts(device, treePath(tree, node(p))).columns.map(c => c[0]))) over[kind]++;
  }
  return over;
}

test('the wires over the hard columns (#10540): the search counts every connection as the analysis does, over block RAMs, DSP48A1s and the clocks; with those much longer too, and the period is the shorter for it', { timeout: 300000 }, async () => {
  // (a block RAM's word multiplied, back to its address, with registers at pads of the left side and of the right's)
  const nl = await s6Verilog(`module m(input clk, input [7:0] d, input [3:0] l, input [3:0] r, output reg [3:0] y, output [3:0] z);
  reg [8:0] mem [0:1023]; reg [8:0] w = 0; reg [7:0] a = 0; reg [17:0] p = 0; reg [3:0] lq = 0, rq = 0;
  always @(posedge clk) begin lq <= l; rq <= r; if (d[7]) mem[{2'b0, a ^ d}] <= {1'b0, d}; w <= mem[{2'b0, a}];
    p <= (w ^ {5'b0, lq}) * {1'b0, d ^ a ^ {rq, lq}}; a <= a ^ p[15:8] ^ {4'b0, lq & rq} ^ {7'b0, ^w}; y <= p[7:4] ^ rq; end
  assign z = l ^ r;
endmodule`);
  const pads = (name, locs) => locs.map((loc, i) => [`${name}<${i}>`, loc]);
  const x = await routed(s6Phys(nl, [['clk', 'V10'], ...pads('d', NEXYS3_SW), ...pads('l', ['L2', 'L1', 'K2', 'K1']), ...pads('r', ['L17', 'L18', 'K17', 'K18']), ...pads('y', NEXYS3_LD.slice(0, 4)), ...pads('z', NEXYS3_LD.slice(4))]
    .map(([n, l]) => `NET "${n}" LOC = "${l}" ;`).join('\n')));
  const model = speedModelS6(LX16), times = k => ({ ...model, wires: { ...model.wires, columns: Object.fromEntries(Object.entries(model.wires.columns).map(([c, o]) => [c, Object.fromEntries(Object.entries(o).map(([by, ns]) => [by, k * ns]))])) } });
  const plain = fasterPinsS6(x, device, { allow: known, model: times(0) }), kept = {};
  for (const k of [1, 10]) {
    const m = times(k), r = kept[k] = fasterPinsS6(x, device, { allow: known, model: m }), over = delaysHold(r, m);
    same(x, again(r.design));
    assert.ok(r.moved > 0);
    for (const kind of ['ram', 'dsp', 'clk']) assert.ok(over[kind] >= 10, `${kind}: ${over[kind]}`);
  }
  // (what the terms are for: ten times as long, the routes chosen without them are slower than those chosen with them)
  const period = d => analyzeTimingS6(d, device, { model: times(10) }).period;
  assert.ok(period(kept[10].design) < period(x) && period(kept[10].design) < period(plain.design), `${period(x)}; ${period(plain.design)} chosen without the terms, ${period(kept[10].design)} with them`);
});

test('the routes searched towards their pin (#11467): the design of the search by delay alone, a fifth of the nodes at most; what is left to a pin is never more than what a route takes', { timeout: 600000 }, async () => {
  // (stopwatch-fpga and vga-fpga: more moved than blinky-fpga's; the two agree connection by connection)
  for (const example of ['stopwatch-fpga', 'vga-fpga']) {
    const x = await routed(await s6Example(example, 'nexys3')), all = r => JSON.stringify([writeXdl(r.design), r.moved, r.pins, [...r.before], [...r.after], [...r.delays()]]);
    const r = fasterPinsS6(x, device, { allow: known }), blind = fasterPinsS6(x, device, { allow: known, blind: true });
    assert.ok(r.moved > 0, example);
    assert.equal(all(r), all(blind), example);
    assert.ok(r.visited > 0 && r.visited < blind.visited / 5, `${example}: ${r.visited} nodes, ${blind.visited} by the delay alone`);
    // every routed connection, from each of its nodes on: the bound against the delays the search counts
    const w = speedModelS6(LX16).wires, { general } = routingResources(device), column = columnDelay(device, w);
    const classOf = n => CLASSES6[wireClass6(nodeWire(device, n)[1])], cost = n => (w.classes[classOf(n)] ?? 0) + (w.types[nodeType(device, n)] ?? w.other), over = (n, from) => (from < 0 ? null : column.of(classOf(n), from));
    const bound = routeBound(device, { general, cost, over, columnX: column.x }), insts = new Map(x.insts.map(i => [i.name, i])), node = q => device.sitePinNode(insts.get(q.inst).site, q.pin);
    let checked = 0, near = 0;
    for (const n of x.nets) {
      if (!n.pips.length || !n.outpins.length) continue;
      const tree = netTree(n.pips, [node(n.outpins[0])], device), by = new Map();   // node -> the tile of the switch that drives it
      for (const p of n.pips) { const k = device.tile(p.tile), [a, b] = device.pipNodes(k, device.findPip(k, p.from, p.to)); by.set(tree.parent.get(b) === a ? b : a, k); }
      for (const p of n.inpins) {
        const path = treePath(tree, node(p)), pin = path && bound.toPin(path.at(-1));
        // (the general interconnect's: the clocks' lines are not searched)
        if (!path || path.length < 3 || !path.slice(1, -1).every(q => general[q])) continue;
        let rest = 0;
        for (let i = path.length - 2; i > 0; i--) {
          const from = over(path[i], by.get(path[i])), to = column.x(by.get(path[i + 1]));
          rest += Math.max(0, cost(path[i + 1])) + (from && to >= 0 ? from[to] : 0);
          const least = bound.left(path[i], pin);
          assert.ok(least <= rest + 1e-9, `${n.name} to ${p.inst}.${p.pin}: ${least} ns at least, ${rest} taken`);
          checked++; if (least > rest / 2) near++;
        }
      }
    }
    // (and it is worth something: over half of the delay left, on most)
    assert.ok(checked > 500 && near > checked / 2, `${near} of ${checked}`);
  }
});

test('a design with no clock: nothing to make faster', { timeout: 300000 }, async () => {
  const x = await routed(await s6Example('gates-fpga', 'nexys3'));
  const r = fasterPinsS6(x, device, { allow: known });
  assert.deepEqual([r.moved, r.design === x, r.before.size], [0, true, 0]);
});
