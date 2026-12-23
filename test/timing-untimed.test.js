// The paths between two clocks that nextpnr checks no constraint of (#9903): named in the log and the timing report of its
// families, kept in the report (timing.untimed), and never "All constraints were met." over them. On nextpnr's report made
// here, then on a two-clock design of the iCE40, the ECP5, the GateMate, the Gowin, the Nexus, the Cyclone V and the 7-series. The Spartans': timing-inverted-clock.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { NEXTPNR_UNTIMED, besideCapture, metOnTimed, nextpnrUntimed, uniquePairs, untimedLine } from '../packages/silinx-fpga/src/timing-untimed.js';
import { xc7Timing, xc7TimingText } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { runFlow, yosysNode, loadBitDbXc7, nextpnrIce40Node, nextpnrEcp5Node, nextpnrGatemateNode, nextpnrGowinNode, nextpnrMistralNode, nextpnrNexusNode, nextpnrXc7Node } from '../packages/silinx-fpga/src/node.js';
import { OPEN_REPORTS } from '../server/mcp-processes.js';

const LINE = 'Not timed: the paths between clock clk and clock clk2 (no constraint between two clocks: nextpnr checks each clock alone).';
const MET = 'The constraints were met on the paths timed; the paths between 1 pair(s) of clocks were not.';

test('nextpnrUntimed: the pairs of two clocks, each once by its clocks\' names; none for one clock\'s edges, an input\'s or an output\'s path', () => {
  const at = (from, to) => ({ from, to, path: [] }), bare = n => n.replace(/\$glb$/, '');
  const report = { critical_paths: [at('posedge b$glb', 'posedge a'), at('negedge a', 'posedge b'), at('posedge a', 'negedge a'), at('posedge b', 'posedge b$glb'), at('<async>', 'posedge a'), at('posedge b', '<async>'), at('posedge c', 'posedge a')] };
  assert.deepEqual(nextpnrUntimed(report, bare), [['a', 'b'], ['a', 'c']]);
  // (a constant is no clock: a block RAM's unused port, its clock tied; a design's own net of such a name is one)
  assert.deepEqual(nextpnrUntimed({ critical_paths: [at('posedge $PACKER_VCC_NET', 'posedge a'), at('posedge a', 'negedge $PACKER_GND'), at('posedge PACKER_VCC', 'posedge a')] }), [['PACKER_VCC', 'a']]);
  assert.deepEqual([nextpnrUntimed({}), nextpnrUntimed(null), uniquePairs([])], [[], [], []]);
  assert.equal(untimedLine(['clk', 'clk2'], NEXTPNR_UNTIMED), LINE);
  assert.equal(metOnTimed([['clk', 'clk2']]), MET);
});

test('besideCapture: the logic analyzer\'s own pair (its clock, JTAG\'s tck) left out with a capture alone; every other pair kept', () => {
  const pairs = [['clk', 'clk2'], ['clk', 'tck'], ['silinx_board_clk', 'tck'], ['clk', 'tck_2']];
  assert.deepEqual(besideCapture(pairs, { probes: ['q'] }), [['clk', 'clk2'], ['clk', 'tck_2']]);
  assert.deepEqual(besideCapture(pairs, undefined), pairs);   // (a design's own tck)
  assert.deepEqual([besideCapture(undefined, {}), besideCapture(undefined, null)], [[], []]);
});

test('xc7Timing: the pairs by the names of the create_clocks; none said when no constraint asks for a clock', () => {
  const report = { fmax: { $a: { achieved: 200, constraint: 100 }, $b: { achieved: 200, constraint: 125 } }, critical_paths: [{ from: 'posedge $a', to: 'posedge $b' }] };
  const t = xc7Timing(report, [{ net: 'clk', mhz: 100 }, { net: 'clk2', mhz: 125 }]);
  assert.deepEqual([t.met, t.untimed], [true, [['clk', 'clk2']]]);
  assert.ok(xc7TimingText(t, 'xc7a35t').endsWith(`\n${LINE}\n\n${MET.slice(0, -1)} (nextpnr's estimate).\n`));
  const free = xc7Timing({ fmax: { $a: { achieved: 200, constraint: 12 }, $b: { achieved: 200, constraint: 12 } }, constrained: [], critical_paths: report.critical_paths });
  assert.deepEqual([free.met, 'untimed' in free], [null, false]);
});

test('the MCP server\'s Place & Route report: met on the paths timed, the pairs not timed', () => {
  const r = { top: 'top', par: { routed: true }, timing: { met: true, minPeriodNs: 5, maxFreqMHz: 200, untimed: [['clk', 'clk2']] } };
  assert.equal(OPEN_REPORTS.par(r), 'Place and route (Silinx toolchain) of top: all signals are completely routed.\nTiming constraints: met on the paths timed; minimum period 5 ns (200 MHz).\nNot timed: the paths between clock clk and clock clk2.');
  assert.match(OPEN_REPORTS.par({ ...r, timing: { ...r.timing, untimed: undefined } }), /Timing constraints: all met; minimum period 5 ns \(200 MHz\)\.$/);
});

// a counter on each clock, the second adding the first's (crossed) or not
const design = crossed => `module top(input clk, input clk2, input d, output reg q);
reg [7:0] a = 0, c = 0;
always @(posedge clk) a <= a + 1 + d;
always @(posedge clk2) begin c <= c + ${crossed ? 'a' : '3'}; q <= c[7]; end
endmodule
`;
const pin = (p, n) => `set_property -dict { PACKAGE_PIN ${p} IOSTANDARD LVCMOS33 } [get_ports ${n}]\n`;
const clocks = '# create_clock -name clk -period 10.000 [get_ports {clk}]\n# create_clock -name clk2 -period 12.500 [get_ports {clk2}]\n';
const FAMILIES = [
  { spec: { family: 'ice40', device: 'ice40up5k', pkg: 'sg48' }, ext: 'pcf', nextpnr: () => ({ ice40: nextpnrIce40Node() }), cons: 'set_io clk 35\nset_io clk2 37\nset_io d 10\nset_io q 11\nset_frequency clk 100\nset_frequency clk2 80\n' },
  { spec: { family: 'ecp5', device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6' }, ext: 'lpf', nextpnr: () => ({ ecp5: nextpnrEcp5Node() }),
    cons: ['clk G2', 'clk2 H2', 'd C1', 'q B2'].map(x => `LOCATE COMP "${x.split(' ')[0]}" SITE "${x.split(' ')[1]}";\n`).join('') + 'FREQUENCY PORT "clk" 100 MHZ;\nFREQUENCY PORT "clk2" 80 MHZ;\n' },
  { spec: { family: 'gatemate', device: 'ccgm1a1', pkg: 'fbga324' }, ext: 'ccf', nextpnr: () => ({ gatemate: nextpnrGatemateNode() }),
    cons: `Net "clk" Loc = "IO_SB_A8";\nNet "clk2" Loc = "IO_SB_A7";\nNet "d" Loc = "IO_EB_B0";\nNet "q" Loc = "IO_EB_B1";\n${clocks}` },
  { spec: { family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, ext: 'cst', warned: /^WARNING:Place - Failed to route net 'd_IBUF_I_O' from \S+ to \S+ using dedicated routing\.$/, nextpnr: () => ({ gowin: nextpnrGowinNode() }),
    cons: `IO_LOC "clk" 52;\nIO_LOC "clk2" 51;\nIO_LOC "d" 10;\nIO_LOC "q" 11;\n${clocks.replace(/# /g, '// ')}` },
  { spec: { family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, ext: 'pdc', nextpnr: () => ({ crosslinknx: nextpnrNexusNode() }),
    cons: ['clk E13', 'clk2 L5', 'd G13', 'q L19'].map(x => `ldc_set_location -site {${x.split(' ')[1]}} [get_ports {${x.split(' ')[0]}}]\n`).join('') + clocks.replace(/# /g, '') },
  { spec: { family: 'cyclone5', device: '5ceba4', pkg: 'f23', speed: 'c7' }, ext: 'qsf', nextpnr: () => ({ cyclone5: nextpnrMistralNode() }),
    cons: ['clk PIN_M9', 'clk2 PIN_H13', 'd PIN_U13', 'q PIN_AA2'].map(x => `set_location_assignment ${x.split(' ')[1]} -to ${x.split(' ')[0]}\n`).join('') + clocks },
  { spec: { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, ext: 'xdc', nextpnr: () => ({ xc7: nextpnrXc7Node() }), more: { bitDb: () => loadBitDbXc7('xc7a35tcpg236-1') }, estimate: true,
    cons: pin('W5', 'clk') + pin('V17', 'clk2') + pin('V16', 'd') + pin('U16', 'q') + clocks.replace(/# /g, '') },
];
for (const f of FAMILIES) {
  test(`#9903 ${f.spec.family}: a path between two constrained clocks is said not timed, in the log and the report; with none, all constraints met`, { timeout: 300000 }, async () => {
    const build = async crossed => {
      const files = {}, log = [];
      const r = await runFlow({ top: 'top', steps: ['synth', 'translate', 'par', 'trce'], ...f.spec }, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: design(crossed) }], ucf: f.cons, ucfName: `top.${f.ext}`,
        yosys: yosysNode, nextpnr: f.nextpnr(), write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {}, ...f.more });
      assert.ok(r.ok, r.error);
      return { t: r.report.timing, log, text: files['open/timing.txt'], warnings: log.filter(l => /^WARNING/.test(l) && !f.warned?.test(l)) };
    };
    const x = await build(true);
    assert.deepEqual([x.t.met, x.t.untimed, x.warnings], [true, [['clk', 'clk2']], []]);
    assert.deepEqual(x.log.filter(l => /^Not timed/.test(l)), [LINE]);
    assert.match(x.log.find(l => /^Timing \(/.test(l)), /: the constraints met on the paths timed, minimum period /);
    assert.ok(x.text.endsWith(`\n${LINE}\n\n${f.estimate ? `${MET.slice(0, -1)} (nextpnr's estimate).` : MET}\n`), x.text);
    const one = await build(false);
    assert.deepEqual([one.t.met, one.t.untimed, one.warnings], [true, undefined, []]);
    assert.doesNotMatch(one.log.join('\n') + one.text, /[Nn]ot timed|paths timed/);
    assert.match(one.text, /\nAll constraints (were met|met \(nextpnr's estimate\))\.\n$/);
  });
}
