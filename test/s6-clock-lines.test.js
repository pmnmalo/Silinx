// The Spartan-6's global clock lines in Silinx's bit database (#9905, packages/silinx-fpga/src/fpga/s6/clock-lines.js): the
// slices each line does not reach found again from the device description and the bit database, by the lines' own switches;
// the pad a clock input without a LOC takes; the reasons a clock could not be routed.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { unknownPipsS6 } from '../packages/silinx-fpga/src/fpga/s6/nextpnr-export.js';
import { clockPad, clockRouteReason, lineMisses, lineOf } from '../packages/silinx-fpga/src/fpga/s6/clock-lines.js';
import { fixedSitesS6 } from '../packages/silinx-fpga/src/fpga/s6/fixed-sites.js';
import { s6Sites } from '../packages/silinx-fpga/src/fpga/s6/sites.js';
import { s6Phys, s6Verilog } from './s6-lib.mjs';

// the general interconnect's wires: a clock on a global buffer is kept off them (nextpnr's spartan6.cc)
const GENERAL = /^((EE|EL|ER|NE|NL|NN|NR|NW|SE|SL|SR|SS|SW|WL|WR|WW)[124][A-Z]|LOGICIN|LOGICOUT|FAN|GFAN|KEEP\d|VCC_WIRE|GND_WIRE)/;
for (const part of ['xc6slx9csg324-3', 'xc6slx16csg324-3', 'xc6slx45csg324-3']) {
  test(`lineMisses: the ${part}'s lines, as its description and bit database have them`, () => {
    const d = loadDeviceCache(part), unknown = new Set();
    for (const [t, pips] of Object.entries(unknownPipsS6(d, loadBitDbS6(part)).pips)) for (const i of pips) unknown.add(d.tile(t) * 65536 + i);
    const general = new Map(), isGeneral = n => general.get(n) ?? general.set(n, d.nodeNames(n).some(x => GENERAL.test(x.name))).get(n);
    const slices = d.sites().map(s => s.name).filter(n => /^SLICE_/.test(n)).map(s => d.sitePinNode(s, 'CLK'));
    const found = {}, table = {};
    for (const { name } of d.sites('BUFGMUX')) {
      const from = d.sitePinNode(name, 'O'), seen = new Set([from]);
      assert.equal(+/_SITE(\d+)$/.exec(d.nodeName(from))[1], lineOf(name));
      for (let q = [from]; q.length;) {
        const next = [];
        for (const n of q) d.forEachPip(n, (to, k, i, flags) => {
          if (seen.has(to) || unknown.has(k * 65536 + i) || isGeneral(to) || (flags & 2 && !/ BUFH$/.test(d.pip(k, i).routethru))) return;
          seen.add(to); next.push(to);
        });
        q = next;
      }
      found[name] = slices.filter(n => !seen.has(n)).length; table[name] = lineMisses(part, name);
    }
    assert.equal(Object.keys(found).length, 16);
    assert.deepEqual(table, found);
  });
}

test('#9905 a clock input without a LOC: on a pad whose line reaches the device, each clock one of its own', async () => {
  const sites = s6Sites(loadDeviceCache('xc6slx16csg324-3'));
  const all = { pad: () => true, bufg: () => true };
  assert.equal(lineMisses(sites.part, clockPad(sites, all).bufg[0]), 0);
  // (only a pad of line 0 left: that one; none: null)
  const line0 = [...sites.pads.values()].find(p => p.bufg.some(b => lineOf(b) === 0));
  assert.equal(clockPad(sites, { ...all, pad: p => p === line0 }), line0);
  assert.equal(clockPad(sites, { ...all, pad: () => false }), null);
  const ports = Array.from({ length: 6 }, (_, i) => `c${i}`);
  const { phys } = s6Phys(await s6Verilog(`module m(${ports.map(p => `input ${p}`).join(', ')}, input d, output reg [5:0] q); ${ports.map((p, i) => `always @(posedge ${p}) q[${i}] <= d;`).join(' ')} endmodule`));
  const { fixed, warnings } = fixedSitesS6(phys, sites);
  const lines = phys.insts.filter(i => i.kind === 'bufg').map(i => fixed.get(i.name));
  assert.deepEqual([lines.length, new Set(lines).size, lines.filter(b => lineMisses(sites.part, b)), warnings], [6, 6, [], []]);
});

test('clockRouteReason: the logic, a pad that is no clock pin, a line that does not reach; null for any other net', () => {
  const sites = { part: 'xc6slx16csg324-3', pads: new Map([['V10', { bufg: ['BUFGMUX_X3Y13'] }], ['T5', { bufg: [] }]]) };
  const net = (name, [i, p], ...ins) => ({ name, outpins: [{ inst: i, pin: p }], inpins: ins.map(([inst, pin]) => ({ inst, pin })) });
  const inst = (name, type, site) => ({ name, type, site, cfg: type === 'IOB' ? [{ attr: 'PAD', name: `${name}_port`, value: '' }] : [] });
  const design = { insts: [inst('s', 'SLICEX'), inst('r', 'RAMB16BWER'), inst('p', 'IOB', 'T5'), inst('v', 'IOB', 'V10'), inst('b', 'BUFG'), inst('d', 'DCM')],
    nets: [net('$1', ['s', 'AQ'], ['b', 'I0']), net('g', ['b', 'O'], ['s', 'CLK']), net('$2', ['s', 'A'], ['x', 'I0']), net('n', ['r', 'DOA0'], ['x', 'I0']), net('$p', ['p', 'I'], ['b', 'I0']), net('$v', ['v', 'I'], ['b', 'I0']), net('$d', ['d', 'CLK0'], ['b', 'I0'])] };
  const why = (n, to = 'X30Y36/I0_GCLK_SITE2', from = 'X1Y1/X_AQ') => clockRouteReason(design, sites, `ERROR: Failed to route arc 0.0 of net '${n}', from ${from} to ${to}.`);
  assert.match(why('$1').reason, /made by its logic \(g, from a flip-flop\): Silinx has no route from the logic to a global clock buffer of the xc6slx16csg324-3$/);
  assert.match(why('$1').hint, /use an enable/);
  assert.match(why('$2').reason, /\(from a LUT\)/);
  assert.match(why('n').reason, /\(n, from a RAMB16BWER\)/);
  assert.match(why('$p').reason, /^the clock p_port is on pad T5, not a clock pin \(GCLK\)/);
  // (line 0's way from the logic is known: another placement may route it)
  assert.deepEqual([why('$1').final, why('$1', 'X30Y36/I0_GCLK_SITE0').final], [true, false]);
  assert.match(why('g', 'X6Y33/L_CLK', 'X30Y36/O_GCLK_SITE0').reason, /^the global clock line 0 does not reach a part of the xc6slx16csg324-3/);
  for (const x of [why('$v'), why('$d'), why('none'), why('g', 'X6Y33/L_A1', 'X30Y36/O_GCLK_SITE12'), clockRouteReason(design, sites, 'it stopped')]) assert.equal(x, null);
});
