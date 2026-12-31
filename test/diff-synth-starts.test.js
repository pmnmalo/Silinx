// The differential test's power-up (#12037, test/diff-synth.js): a register with no initial value that became a set flip-flop starts
// at 1 on the FPGA (#11726), where the RTL's runs at 0 and at X do not. One more run starts it where the netlist does; a register
// that has an initial value keeps it, and what comes after the start is compared as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffSynth, compareNetlist, frontEnd, netlistStarts } from './diff-synth.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

// q is set by s and picks what y takes: at 0 it is b, at X too (an if on X takes its else), at 1 (the set flip-flop's start) a
const picks = (start = '') => [{ path: 't.v', lang: 'verilog', text: `module t(input clk, s, en, a, b, output reg y, output z);
reg q${start};
assign z = q;
always @(posedge clk) begin if (s) q <= 1; else if (en) q <= a ^ b; if (q) y <= a; else y <= b; end
endmodule` }];
// (the set and the enable stay low at the beginning, so that the start is seen)
const sim = { cycles: 120, clock: 'clk', prob: { s: 0.05, en: 0.05, a: 0.5, b: 0.5 }, start: { s: 0, en: 0, a: 1, b: 0 } };
const short = r => [r.status, r.powerUp, r.engine];

for (const engine of ['cells', 'unisim']) {
  test(`#12037 a register with no initial value starts where its set flip-flop does (${engine})`, { timeout: 300000 }, async () => {
    const r = await diffSynth({ name: 'starts', sources: picks(), top: 't', sim, engine });
    assert.deepEqual(short(r), ['pass', 'netlist', engine], r.report);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.idle, undefined);
    // with an initial value written, either one, no further run is needed
    for (const v of [0, 1]) assert.deepEqual(short(await diffSynth({ name: 'starts', sources: picks(` = ${v}`), top: 't', sim, engine })), ['pass', undefined, engine], `q = ${v}`);
    // and one rule forced is that rule alone
    assert.equal((await diffSynth({ name: 'starts', sources: picks(), top: 't', sim, engine, powerUp: true })).status, 'mismatch');
  });
}

// a design's netlist changed by hand, then compared
const compared = async (sources, change) => {
  const { design } = frontEnd(sources, 't'), syn = await synthesizeOpen(design, { run: yosysNode });
  const json = JSON.parse(syn.files['t.json']), cells = Object.values(json.modules.t.cells);
  change(cells, json.modules.t);
  return compareNetlist(design, { ...syn, files: { ...syn.files, 't.json': JSON.stringify(json) } }, { name: 'starts', sim, engine: 'cells' });
};

test('#12037 a wrong start is still a difference: a register that has an initial value keeps it', { timeout: 300000 }, async () => {
  for (const v of [0, 1]) {
    const r = await compared(picks(` = ${v}`), (cells, m) => {
      const q = cells.find(c => /^FD/.test(c.type) && c.connections.Q[0] === m.netnames.q.bits[0]);
      assert.match(q.parameters.INIT, new RegExp(`${v}$`));
      q.parameters.INIT = String(1 - v);
    });
    assert.deepEqual([r.status, r.mismatch.cycle], ['mismatch', 0], `q = ${v}`);
    assert.ok(r.mismatch.ports.includes('z'));
  }
});

test('#12037 wrong logic is still a difference, its registers started as the netlist\'s', { timeout: 300000 }, async () => {
  assert.equal((await compared(picks(), () => {})).status, 'pass');
  // q's data: its LUT's table inverted (what q takes when it is enabled)
  const r = await compared(picks(), (cells, m) => {
    const q = cells.find(c => /^FD/.test(c.type) && c.connections.Q[0] === m.netnames.q.bits[0]);
    const lut = cells.find(c => /^LUT/.test(c.type) && c.connections.O[0] === q.connections.D[0]);
    lut.parameters.INIT = [...lut.parameters.INIT].map(b => (b === '1' ? '0' : '1')).join('');
  });
  assert.equal(r.status, 'mismatch');
  assert.ok(r.mismatch.cycle > 0);
});

test('#12037 the registers of an instance, of an array and of a bus by their names in the netlist', { timeout: 300000 }, async () => {
  const text = `module sub(input clk, s, en, a, b, output reg y);
reg [2:0] r; reg [1:0] m [5:4];
always @(posedge clk) begin
  if (s) begin r <= 3'b110; m[5] <= 2'b01; end else if (en) begin r <= {a, b, a}; m[5] <= m[4]; end
  if (en) m[4] <= {b, a};
  if (r[1]) y <= a; else y <= b;
  if (m[5][0] & r[2] & ~r[0]) y <= a; else if (m[5][1]) y <= ~b;
end
endmodule
module t(input clk, s, en, a, b, output y); sub u(clk, s, en, a, b, y); endmodule`;
  const { design } = frontEnd([{ path: 't.v', lang: 'verilog', text }], 't'), syn = await synthesizeOpen(design, { run: yosysNode });
  assert.deepEqual([...netlistStarts(syn.files['t.json'], 't')].sort(), [['u.m[1]', 1n], ['u.r', 6n]]);
  assert.deepEqual(short(compareNetlist(design, syn, { name: 'starts', sim })), ['pass', 'netlist', 'cells']);
});

test('#12037 the starts are read through buffers and inverters; a name of no flip-flop, a start at 0 and a hidden name are none', () => {
  const ff = (type, Q, INIT) => ({ type, parameters: { INIT }, connections: { Q: [Q] } }), gate = (type, I, O) => ({ type, connections: { I: [I], O: [O] } });
  const cells = { a: ff('FDSE', 2, 'x'), b: ff('FDRE', 3, 'x'), c: ff('FDRE', 4, '1'), d: ff('FDPE', 5, '0'), e: gate('OBUF', 2, 6), f: gate('INV', 3, 7), g: gate('INV', 2, 8), h: gate('INV', 99, 9), l: ff('LDPE', 10, 'x') };
  const names = { set: [2], zero: [3], one: [4], low: [5], pad: [6], not0: [7], not1: [8], input: [99], notInput: [9], latch: [10], bus: [3, 2, 9, '1', 4] };
  const netnames = Object.fromEntries([...Object.entries(names).map(([n, bits]) => [n, { bits, hide_name: 0 }]), ['$q', { bits: [2], hide_name: 1 }]]);
  assert.deepEqual(Object.fromEntries(netlistStarts({ modules: { t: { cells, netnames } } }, 't')), { set: 1n, one: 1n, pad: 1n, not0: 1n, latch: 1n, bus: 18n });
});
