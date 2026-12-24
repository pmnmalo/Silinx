// The Spartan-3E's outputs on input-only pins (#10335, open-flow-nextpnr.js outputsOnInputPads), against each device's own
// bit database, its input-only pads those of Xilinx's pinout tables; and the flow: refused before the placement by the
// port and the pin, with the bitstream's step and without it; an inout the design only reads, an input there, kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runFlow } from '../src/open-flow-core.js';
import { outputsOnInputPads } from '../src/open-flow-nextpnr.js';
import { loadDb } from '../src/fpga/bitdb-node.js';
import { loadDeviceCache, findDeviceGraph } from '../src/fpga/device-node.js';
import { yosysNode } from '../src/synth-open-node.js';
import { nextpnrNode } from '../src/nextpnr-node.js';

const padsOf = f => JSON.parse(fs.readFileSync(new URL(`../bitdb/${f}-pads.json`, import.meta.url), 'utf8')).padFeatures;

test('#10335 each device: the pads an output or an inout is refused on are the package\'s input-only pins, an input on none', () => {
  // (the counts of core/package-io-s3.js, compared pin by pin in test/input-only-pins.test.js)
  for (const [f, n] of [['xc3s100e-cp132', 11], ['xc3s250e-cp132', 7], ['xc3s500e-fg320', 56], ['xc3s1200e-fg320', 56]]) {
    const pads = padsOf(f), all = mode => outputsOnInputPads(Object.keys(pads).map(loc => ({ name: loc, loc, mode })), pads);
    assert.equal(all('O').length, n, f);
    assert.equal(all('IO').length, n, f);
    assert.deepEqual(all('I'), [], f);
  }
  const pads = padsOf('xc3s1200e-fg320');
  assert.deepEqual(outputsOnInputPads([{ name: 'y', loc: 'r4', mode: 'O' }, { name: 'z', loc: 'E17', mode: 'IO' }, { name: 'a', loc: 'R4', mode: 'I' }, { name: 'b', loc: 'Z99', mode: 'O' }], pads),
    ['place: y is an output and R4 is an input-only pin', 'place: z is an inout and E17 is an input-only pin']);
  assert.deepEqual(outputsOnInputPads([{ name: 'y', loc: 'R4', mode: 'O' }], {}), []);
});

test('#10335 the flow: an output on R4 of the XC3S1200E refused before the placement; an inout only read, placed', { timeout: 300000 }, async () => {
  const device = loadDeviceCache(findDeviceGraph('xc3s1200efg320-4')), db = loadDb('xc3s1200efg320', { graph: device });
  const spec = { top: 't', part: 'xc3s1200efg320-4', device: 'xc3s1200e', pkg: 'fg320', family: 'spartan3e', seed: 1, effort: 1, startupClk: 'JtagClk' };
  const run = async (steps, text, ucf) => {
    const lines = [], store = {};
    const r = await runFlow({ ...spec, steps }, {
      log: l => lines.push(l), sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf, ucfName: 't.ucf', device: () => device, bitDb: () => db, yosys: yosysNode,
      nextpnr: { spartan3e: nextpnrNode() }, write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => (typeof store[n] === 'string' ? store[n] : null), save: () => {},
    });
    return { ok: r.ok, lines, store };
  };
  const STEPS = ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'];
  const ucf = 'NET "a" LOC = "G18" | IOSTANDARD = LVCMOS33 ;\nNET "y" LOC = "R4" | IOSTANDARD = LVCMOS33 ;\n';
  for (const steps of [STEPS, STEPS.slice(0, -1)]) {
    const r = await run(steps, 'module t(input a, output y);\n  assign y = ~a;\nendmodule\n', ucf);
    assert.equal(r.ok, false);
    assert.deepEqual(r.lines.slice(r.lines.findIndex(l => /^ERROR/.test(l))).map(l => l.trim()), ['ERROR:Silinx - 1 output(s) on input-only pins', 'place: y is an output and R4 is an input-only pin',
      'Give them other pins in the constraints (UCF); constraints made for another board or device do this.', '=== SILINX FAILED par (exit 1) ===']);
    assert.equal(r.store['open/routed.xdl'], undefined);
    assert.deepEqual(r.lines.filter(l => /warning/i.test(l)), []);
  }
  const r = await run(STEPS, 'module t(inout a, output y);\n  assign y = ~a;\nendmodule\n', 'NET "a" LOC = "R4" | IOSTANDARD = LVCMOS33 ;\nNET "y" LOC = "J14" | IOSTANDARD = LVCMOS33 ;\n');
  assert.equal(r.ok, true, r.lines.slice(-12).join('\n'));
  assert.deepEqual(r.lines.filter(l => /warning/i.test(l)), []);
});
