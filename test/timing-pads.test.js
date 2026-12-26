// Silinx toolchain - the pads of an I/O standard with no measured delay (#10898): timed with LVCMOS25's, named in the timing
// report and the console, and never "All constraints were met." over an OFFSET that counts one; on the Spartan-3E and the
// Spartan-6 (packages/silinx-fpga/src/fpga/timing-pads.js).
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { metUnmeasured, unmeasuredLine, unmeasuredPads } from '../packages/silinx-fpga/src/fpga/timing-pads.js';
import { padDelays, padUnmeasured } from '../packages/silinx-fpga/src/fpga/timing-arcs.js';
import { padDelaysS6, padUnmeasuredS6 } from '../packages/silinx-fpga/src/fpga/s6/timing.js';
import { S6_SPEED_3 } from '../packages/silinx-fpga/src/fpga/s6/timing-model.js';
import { S6_SPEED_2 } from '../packages/silinx-fpga/src/fpga/s6/timing-model-2.js';
import { loadDeviceCache } from '../packages/silinx-fpga/src/fpga/device-node.js';
import { orderOpenSteps } from '../packages/silinx-fpga/src/open-steps.js';
import { loadBitDbS6 } from '../packages/silinx-fpga/src/fpga/s6/bitdb-node.js';
import { nextpnrS6Node } from '../packages/silinx-fpga/src/nextpnr-s6-node.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { OPEN_REPORTS } from '../server/mcp-processes.js';
import { flow } from './timesim-lib.mjs';

const iob = (name, cfg) => ({ name, type: 'IOB', cfg: Object.entries(cfg).map(([attr, value]) => ({ attr, name: '', value })) });
test('padUnmeasured: a Spartan-3E pad whose delay is LVCMOS25\'s; an output below 2.5 V too, its input measured', () => {
  const of = s => padUnmeasured(iob('p', { IOATTRBOX: s }));
  for (const s of ['LVCMOS33', 'LVTTL', 'LVCMOS25']) assert.deepEqual(of(s), { in: null, out: null }, s);
  for (const s of ['LVCMOS18', 'LVCMOS15', 'LVCMOS12']) assert.deepEqual(of(s), { in: null, out: s }, s);
  assert.deepEqual(of('SSTL2_I'), { in: 'SSTL2_I', out: 'SSTL2_I' });
  assert.deepEqual(padUnmeasured(iob('p', {})), { in: null, out: null });   // (no standard given: LVCMOS25)
  // the very delays it speaks of
  const d = s => padDelays(iob('p', { IOATTRBOX: s }));
  assert.deepEqual([d('SSTL2_I'), d('LVCMOS18').Tioop], [d('LVCMOS25'), d('LVCMOS25').Tioop]);
});

test('padUnmeasuredS6: a Spartan-6 pad whose delay is LVCMOS25\'s, at both grades; a drive above those measured is not one', () => {
  for (const m of [S6_SPEED_3, S6_SPEED_2]) {
    for (const s of ['LVCMOS33', 'LVTTL', 'LVCMOS25', 'LVCMOS18', 'LVCMOS15', 'LVCMOS12']) assert.deepEqual(padUnmeasuredS6(iob('p', { ISTANDARD: s, OSTANDARD: s, DRIVEATTRBOX: '24' }), m), { in: null, out: null }, s);
    assert.deepEqual(padUnmeasuredS6(iob('p', { ISTANDARD: 'SSTL18_I', OSTANDARD: '#OFF' }), m), { in: 'SSTL18_I', out: null });
    assert.deepEqual(padUnmeasuredS6(iob('p', { OSTANDARD: 'HSTL_I' }), m), { in: null, out: 'HSTL_I' });
    const d = s => padDelaysS6(iob('p', { ISTANDARD: s, OSTANDARD: s, DRIVEATTRBOX: '12', SLEW: 'SLOW' }), m);
    assert.deepEqual(d('HSTL_I'), d('LVCMOS25'));
  }
});

test('unmeasuredPads: the pads of the paths alone, by direction and standard, a clock\'s port among them; the OFFSETs that count one', () => {
  const X = { IOATTRBOX: 'SSTL2_I' }, M = { IOATTRBOX: 'LVCMOS33' };
  const net = (name, inst, pin, ...ins) => ({ name, outpins: [{ inst, pin }], inpins: ins.map(([i, p]) => ({ inst: i, pin: p })) });
  const design = clk => ({ insts: [iob('clk', clk), iob('d', M), iob('x', X), iob('q', X), iob('r', M), iob('idle', X), { name: 'g', type: 'BUFGMUX', cfg: [] }, { name: 'f', type: 'SLICEL', cfg: [] }],
    nets: [net('clk_i', 'clk', 'I', ['g', 'I0']), net('c', 'g', 'O', ['f', 'CLK'])] });
  const sta = { pads: { inputs: [{ pad: 'd', clock: 'c' }], outputs: [{ pad: 'q', clock: 'c' }, { pad: 'r', clock: 'c' }], padToPad: [{ from: 'x', to: 'r' }] } };
  const offsets = [{ dir: 'in', port: 'd', clock: 'c' }, { dir: 'out', port: 'q', clock: 'c' }, { dir: 'out', port: 'r', clock: 'c' }, { missing: true }, { unsupported: true }];
  const of = clk => unmeasuredPads(design(clk), sta, padUnmeasured, offsets);
  assert.deepEqual(of(M), { pads: [{ dir: 'out', standard: 'SSTL2_I', pads: ['q'] }, { dir: 'in', standard: 'SSTL2_I', pads: ['x'] }], constraints: 1 });
  assert.deepEqual(of(X), { pads: [{ dir: 'in', standard: 'SSTL2_I', pads: ['clk', 'x'] }, { dir: 'out', standard: 'SSTL2_I', pads: ['q'] }], constraints: 3 });
  assert.deepEqual(unmeasuredPads(design(M), {}, padUnmeasured), { pads: [], constraints: 0 });
});

test('unmeasuredLine: what stands for the delay, eight pads named and the others counted; the MCP server\'s report', () => {
  const bus = n => Array.from({ length: n }, (_, i) => `q<${i}>`);
  assert.equal(unmeasuredLine({ dir: 'in', standard: 'PCI33_3', pads: ['d'] }), 'no delay measured for an input at PCI33_3, LVCMOS25\'s in its place: the times at d may be longer than said');
  assert.match(unmeasuredLine({ dir: 'out', standard: 'HSTL_I', pads: bus(8) }), /^no delay measured for an output at HSTL_I, .* q<6>, q<7> may be/);
  assert.match(unmeasuredLine({ dir: 'out', standard: 'HSTL_I', pads: bus(10) }), / q<7> and 2 more may be/);
  const r = { top: 'top', par: { routed: true }, timing: { met: true, minPeriodNs: 5, maxFreqMHz: 200, unmeasured: { pads: [{ dir: 'in', standard: 'PCI33_3', pads: ['d'] }], constraints: 1 } } };
  assert.equal(OPEN_REPORTS.par(r).split('\n').slice(1).join('\n'), 'Timing constraints: met, 1 with a pad whose delay was not measured; minimum period 5 ns (200 MHz).\n'
    + 'Not measured: no delay measured for an input at PCI33_3, LVCMOS25\'s in its place: the times at d may be longer than said.');
  r.timing.unmeasured.constraints = 0;
  assert.match(OPEN_REPORTS.par(r), /\nTiming constraints: all met; /);
});

// a flip-flop from d to q, q's I/O standard not measured (or measured) and alone in its bank (its VCCO), an OFFSET OUT of 50 ns
const SRC = [{ path: 'top.v', lang: 'verilog', text: 'module top(input clk, input d, output reg q);\nreg a;\nalways @(posedge clk) begin a <= d; q <= ~a; end\nendmodule\n' }];
const ucf = (locs, std, offset) => `NET "clk" LOC = "${locs[0]}" | IOSTANDARD = LVCMOS25;\nNET "d" LOC = "${locs[1]}" | IOSTANDARD = LVCMOS25;\nNET "q" LOC = "${locs[2]}" | IOSTANDARD = ${std};\n`
  + `NET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns;\n${offset ? 'NET "q" OFFSET = OUT 50 ns AFTER "clk";\n' : ''}`;
const flowS6 = (spec, sources, sims, cons) => {
  const PART = 'xc6slx16csg324-3', store = {}, lines = [];
  return runOpenFlow({ part: PART, device: 'xc6slx16', pkg: 'csg324', speed: '-3', family: 'spartan6', seed: 1, effort: 1, engine: 'nextpnr', ...spec },
    { log: l => lines.push(l), sources: () => sources, simSources: () => [], ucf: cons, device: () => loadDeviceCache(PART), bitDb: () => loadBitDbS6(PART), yosys: yosysNode, nextpnr: { spartan6: nextpnrS6Node() },
      write: (n, d) => { store[n] = d; return `build/${n}`; }, read: n => store[n] ?? null, save: () => {} }).then(r => ({ ...r, store, lines }));
};
for (const [family, run, locs, std] of [['Spartan-3E', flow, ['B8', 'L3', 'M5'], 'LVCMOS18'], ['Spartan-6', flowS6, ['V10', 'T10', 'A8'], 'SSTL18_I']]) {
  test(`#10898 ${family}: an output at ${std}, never measured: warned in the console, said in the report, the constraint not met without a word; none for LVCMOS33`, { timeout: 300000 }, async () => {
    const build = async (s, offset) => {
      const r = await run({ top: 'top', steps: orderOpenSteps(['trce']) }, SRC, [], ucf(locs, s, offset));
      assert.equal(r.ok, true, r.lines.slice(-6).join('\n'));
      return { warned: r.lines.filter(l => /^WARNING:Timing/.test(l)), verdict: r.lines.filter(l => /onstraints? .*met/.test(l) && !/^constraint/.test(l)), said: r.store['open/timing.txt'].split('\n').filter(l => /no delay measured/.test(l)), t: r.report.timing };
    };
    const line = `no delay measured for an output at ${std}, LVCMOS25's in its place: the times at q may be longer than said`;
    const pads = [{ dir: 'out', standard: std, pads: ['q'] }];
    const x = await build(std, true);
    assert.deepEqual([x.warned, x.said, x.verdict], [[`WARNING:Timing - ${line}`], [`${line}.`], [metUnmeasured(1)]]);
    assert.deepEqual([x.t.met, x.t.unmeasured], [true, { pads, constraints: 1 }]);
    // (the PERIOD alone counts no pad: met, the pad still named)
    const period = await build(std, false);
    assert.deepEqual([period.warned.length, period.verdict, period.t.unmeasured.constraints], [1, ['All constraints were met.'], 0]);
    const ok = await build('LVCMOS33', true);
    assert.deepEqual([ok.warned, ok.said, ok.verdict, ok.t.unmeasured], [[], [], ['All constraints were met.'], undefined]);
  });
}
