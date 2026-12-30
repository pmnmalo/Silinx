// The Gowin's carry chains with a carry in from the logic (#11824, packages/silinx-fpga/src/gowin-carry-in.js): the ALU nextpnr puts before
// the chain gives the signal's value alone, as its corrected packer (6030081) makes it, whatever its open CIN reads on the chip. The
// routed design is held to its source in simulation, that CIN driven 0 and 1; no real board was tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gowinCarryIns } from '../packages/silinx-fpga/src/gowin-carry-in.js';
import { runFlow } from '../packages/silinx-fpga/src/node.js';
import { nextpnrGowinNode } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { route, same, cells, N9 } from './gowin-ram-lib.mjs';

const design = sum => `module t(input clk, d, c, output [3:0] q, output o);
  reg [7:0] r = 8'h5A; reg ci = 0; reg [4:0] y = 0;
  always @(posedge clk) begin r <= {r[6:0], d}; ci <= c; y <= ${sum}; end
  assign q = y[3:0], o = y[4];
endmodule
`;
const CIN = design('r[3:0] + r[7:4] + ci');
const PINS = { clk: 52, d: 25, c: 26, 'q[0]': 10, 'q[1]': 11, 'q[2]': 13, 'q[3]': 14, o: 15 };
const N20 = { device: 'gw2ar-18c', pkg: 'qn88', speed: '-8' }, PINS20 = { ...PINS, clk: 4, 'q[0]': 27, 'q[1]': 28, 'q[2]': 29, 'q[3]': 30, o: 31 };
const lut = c => parseInt(String(c.parameters.RAW_ALU_LUT).slice(-16), 2);
const heads = json => cells(json).filter(c => c.type === 'ALU' && c.parameters.CIN_NETTYPE === 'LOGIC' && !c.connections.CIN?.length);
// the routed design with the heads' open CIN at a constant, as the chip may read it
const driven = (json, v) => {
  const j = JSON.parse(json);
  for (const m of Object.values(j.modules)) {
    let k = 0;
    for (const c of Object.values(m.cells)) if (c.type === 'ALU' && c.parameters.CIN_NETTYPE === 'LOGIC' && !c.connections.CIN?.length) { c.port_directions.CIN = 'input'; c.connections.CIN = [String(v)]; k++; }
    assert.ok(k > 0 || !Object.values(m.cells).some(c => c.type === 'ALU'), 'the chain\'s head');
  }
  return JSON.stringify(j);
};
const INPUTS = { d: 'x[2]', c: 'x[7]' };
const agree = (text, json) => same(text, json, INPUTS, ['q', 'o'], 'o');

for (const [what, dev, pins] of [['Tang Nano 9K', N9, PINS], ['Tang Nano 20K', N20, PINS20]]) {
  test(`#11824 a sum with a signal as its carry in, on the ${what}: the source's result whatever the open carry reads, no warning`, async () => {
    const { r, log, files } = await route(CIN, pins, dev);
    assert.ok(r.ok, `${r.error}\n${log.slice(-10).join('\n')}`);
    assert.deepEqual(log.filter(l => /warning/i.test(l)), []);
    const routed = files['open/routed.json'];
    assert.deepEqual(heads(routed).map(lut), [0x000a]);
    for (const v of [0, 1]) assert.deepEqual(await agree(CIN, driven(routed, v)), ['bad 0', 'o alive'], `CIN ${v}`);
  });
}

test('#11824 the package pinned still has the fault: its own routed design is wrong with that carry at 1 (else nextpnr has 6030081, and gowin-carry-in.js goes)', async () => {
  const { r, again, given } = await route(CIN, PINS);
  assert.ok(r.ok, r.error);
  const own = new TextDecoder().decode((await again(given))['routed.json']);
  assert.deepEqual(heads(own).map(lut), [0x505a]);
  assert.deepEqual(await agree(CIN, driven(own, 0)), ['bad 0', 'o alive']);
  const [bad] = await agree(CIN, driven(own, 1));
  assert.ok(Number(bad.slice(4)) > 100, bad);
});

test('#11824 a sum with no carry in has no such cell: nextpnr\'s routed design as it is', async () => {
  const { r, files, again, given } = await route(design('r[3:0] + r[7:4]'), PINS);
  assert.ok(r.ok, r.error);
  assert.deepEqual(heads(files['open/routed.json']), []);
  assert.equal(files['open/routed.json'], new TextDecoder().decode((await again(given))['routed.json']));
});

const bin = n => n.toString(2).padStart(32, '0');
const alu = (parameters = {}, connections = {}, type = 'ALU') => JSON.stringify({ modules: { top: { cells: { u: { type, parameters: { CIN_NETTYPE: 'LOGIC', RAW_ALU_LUT: bin(0x505a), ...parameters },
  connections: { I0: [2], I2: [3], COUT: [4], ...connections } } } } } });

test('#11824 the routed design: the head\'s LUT alone; every other cell, and a text with none, as they are', () => {
  const want = JSON.parse(alu());
  want.modules.top.cells.u.parameters.RAW_ALU_LUT = bin(0x000a);
  assert.deepEqual(JSON.parse(gowinCarryIns(alu())), want);
  assert.equal(gowinCarryIns(gowinCarryIns(alu())), gowinCarryIns(alu()));
  for (const [what, text] of [['a LUT4 with the same bits', alu({}, {}, 'LUT4')], ['a carry in connected', alu({}, { CIN: [5] })], ['a constant carry in', alu({ CIN_NETTYPE: 'GND' })],
    ['another LUT', alu({ RAW_ALU_LUT: bin(0x0aaa) })], ['no LUT', alu({ RAW_ALU_LUT: undefined })], ['no cell', '{"modules":{"top":{}}}'], ['nothing', '{}']]) assert.equal(gowinCarryIns(text), text, what);
});

test('#11824 Generate Programming File alone, on a routed design of an earlier Silinx: the same .fs as built now', async () => {
  const { files, again, given } = await route(CIN, PINS);
  const own = new TextDecoder().decode((await again(given))['routed.json']), fs = {};
  for (const [k, routed] of [['now', files['open/routed.json']], ['earlier', own]]) {
    const r = await runFlow({ top: 't', family: 'gowin', ...N9, steps: ['bitgen'] }, { log: () => {}, sources: () => [], nextpnr: { gowin: nextpnrGowinNode() }, ucf: '', ucfName: 't.cst',
      write: (n, x) => { fs[k] = typeof x === 'string' ? x : new TextDecoder().decode(x); return n; }, read: n => (n === 'open/routed.json' ? routed : files[n] ?? null), save: () => {} });
    assert.ok(r.ok, r.error);
  }
  assert.ok(fs.now.length > 1000);
  assert.equal(fs.earlier, fs.now);
});
