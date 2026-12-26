// The Spartan-3E's I/Os whose standard or drive the bit database has no bits of (#9718, open-flow-nextpnr.js iosWithoutBits),
// against the database of each device itself: said by their port, with what their pad has, before the placement; and the
// flow: refused at Place & Route when the run makes the bitstream, a warning when it does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runFlow } from '../src/open-flow-core.js';
import { iosWithoutBits } from '../src/open-flow-nextpnr.js';
import { loadDb } from '../src/fpga/bitdb-node.js';
import { loadDeviceCache, findDeviceGraph } from '../src/fpga/device-node.js';
import { yosysNode } from '../src/synth-open-node.js';
import { nextpnrNode } from '../src/nextpnr-node.js';

const padsOf = f => JSON.parse(fs.readFileSync(new URL(`../bitdb/${f}-pads.json`, import.meta.url), 'utf8')).padFeatures;

test('#9718 each device: the outputs and inouts at 3.3 V and 2.5 V, the inputs from 1.2 V, their drives; the others said with what there is', () => {
  for (const f of ['xc3s100e-cp132', 'xc3s250e-cp132', 'xc3s500e-fg320', 'xc3s1200e-fg320']) {
    const pads = padsOf(f), out = Object.keys(pads).find(p => pads[p]['O:LVCMOS33']);
    const said = (...a) => iosWithoutBits(a.map(([mode, iostandard, drive]) => ({ name: 'x', loc: out, mode, iostandard, drive })), [], pads);
    for (const std of ['LVCMOS33', 'LVTTL', 'LVCMOS25', undefined, 'lvcmos33']) assert.deepEqual(said(['I', std], ['O', std], ['IO', std]), [], `${f} ${std}`);
    for (const std of ['LVCMOS18', 'LVCMOS15', 'LVCMOS12']) {
      assert.deepEqual(said(['I', std], ['O', std], ['IO', std]), [`x: an output at ${std}: LVCMOS25, LVCMOS33 or LVTTL only`, `x: an inout at ${std}: LVCMOS25, LVCMOS33 or LVTTL only`], f);
    }
    assert.deepEqual(said(['I', 'PCI33_3']), ['x: an input at PCI33_3: LVCMOS12, LVCMOS15, LVCMOS18, LVCMOS25, LVCMOS33 or LVTTL only']);
    for (const d of ['2', '4', '6', '8', '12', '16']) assert.deepEqual(said(['O', 'LVCMOS33', d], ['IO', 'LVTTL', d]), [], `${f} ${d}`);
    assert.deepEqual(said(['O', 'LVCMOS33', '24'], ['IO', undefined, '16'], ['I', 'LVCMOS25', '16']),
      ['x: DRIVE = 24 at LVCMOS33: 2, 4, 6, 8, 12 or 16 mA only', 'x: DRIVE = 16 at LVCMOS25: 2, 4, 6, 8 or 12 mA only'], f);
    // (the slew needs no check: each output standard has FAST)
    for (const p of Object.values(pads)) if (p['O:LVCMOS33']) for (const k of ['O:SLEW:FAST', 'O:LVTTL:SLEW:FAST', 'O:LVCMOS25:SLEW:FAST']) assert.ok(p[k], `${f} ${k}`);
  }
});

test('#9718 no LOC: what no pad has; a pad that is none: nextpnr\'s to say; an input-only pad\'s output: outputsOnInputPads\'', () => {
  const pads = padsOf('xc3s250e-cp132'), only = Object.keys(pads).find(p => pads[p]['I:LVCMOS33'] && !pads[p]['O:LVCMOS33']);
  assert.ok(only);
  assert.deepEqual(iosWithoutBits([{ name: 'a', loc: 'Z99', iostandard: 'LVCMOS18', mode: 'O' }, { name: 'b', loc: only, iostandard: 'LVCMOS18', mode: 'O' }],
    [{ name: 'c', iostandard: 'LVCMOS18', mode: 'O' }, { name: 'd', mode: 'O' }], pads), ['c: an output at LVCMOS18: LVCMOS25, LVCMOS33 or LVTTL only']);
  assert.deepEqual(iosWithoutBits([], [{ name: 'c', iostandard: 'LVCMOS18', mode: 'O' }], {}), []);
});

test('#9718 the flow, an output at LVCMOS18: refused before the placement when it makes the bitstream; placed and routed with a warning when it does not', { timeout: 300000 }, async () => {
  const device = loadDeviceCache(findDeviceGraph('xc3s250ecp132-4')), db = loadDb('xc3s250ecp132', { graph: device });
  const spec = { top: 't', part: 'xc3s250ecp132-4', device: 'xc3s250e', pkg: 'cp132', family: 'spartan3e', seed: 1, effort: 1, startupClk: 'JtagClk' };
  const run = async (steps) => {
    const lines = [], store = {};
    const r = await runFlow({ ...spec, steps }, {
      log: l => lines.push(l), sources: () => [{ path: 't.v', lang: 'verilog', text: 'module t(input a, output y);\n  assign y = ~a;\nendmodule\n' }],
      ucf: 'NET "a" IOSTANDARD = LVCMOS18 ;\nNET "y" IOSTANDARD = LVCMOS18 ;\n', ucfName: 't.ucf', device: () => device, bitDb: () => db, yosys: yosysNode, nextpnr: { spartan3e: nextpnrNode() },
      write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => (typeof store[n] === 'string' ? store[n] : null), save: () => {},
    });
    return { ok: r.ok, lines, store };
  };
  const bit = await run(['synth', 'translate', 'map', 'par', 'trce', 'bitgen']);
  assert.equal(bit.ok, false);
  assert.deepEqual(bit.lines.slice(bit.lines.findIndex(l => /^ERROR/.test(l))).map(l => l.trim()), [
    'ERROR:Silinx - 1 I/O(s) of an I/O standard or a drive that is not in the bit database: no bitstream', 'y: an output at LVCMOS18: LVCMOS25, LVCMOS33 or LVTTL only',
    'Give them an I/O standard and a drive of the list in the constraints (UCF), with the VCCO of their bank.', '=== SILINX FAILED par (exit 1) ===']);
  assert.equal(bit.store['open/routed.xdl'], undefined);
  assert.deepEqual(bit.lines.filter(l => /warning/i.test(l)), []);
  const par = await run(['synth', 'translate', 'map', 'par', 'trce']);
  assert.equal(par.ok, true, par.lines.join('\n'));
  assert.deepEqual(par.lines.filter(l => /warning/i.test(l)), ['WARNING:Place - y: an output at LVCMOS18: LVCMOS25, LVCMOS33 or LVTTL only in the Silinx toolchain\'s bit database: the bitstream cannot be made',
    'WARNING:Timing - no delay measured for an output at LVCMOS18, LVCMOS25\'s in its place: the times at y may be longer than said']);   // (#10898)
});
