// The constraints that change nothing, said rather than lost (#9330): the XDC's commands Silinx does not read, a -dict with a property it
// does not know, a line continued with a backslash (#9400); the Nexus's keys nextpnr-nexus does not write (#9401) and each of its clocks
// against its own period (#9402); the UCF's PERIOD with a jitter or a HIGH time (#9403); a clock on no port of the design on the Nexus,
// Gowin and GateMate (#9404); one pin on two ports of a 7-series design (#9405).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../packages/silinx-fpga/src/node.js';
import { readXdc, writeXdc } from '../packages/silinx-fpga/src/xdc.js';
import { checkUcf, generateUcf, parseUcf } from '../packages/silinx-fpga/src/ucf.js';
import { nextpnrXdc } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { nexusUnwritten } from '../packages/silinx-fpga/src/open-flow-nexus.js';
import { PIN_ATTRS } from '../core/constraints-check.js';

test('#9400 the XDC: a continued line read, its errors at its first line; a -dict\'s known properties kept, the unknown one said', () => {
  const m = readXdc('create_clock -period 5 \\\n  [get_ports clk]\n# a comment \\\n set_property PACKAGE_PIN A1 [get_ports no]\nset_property -dict {PACKAGE_PIN W5 IN_TERM NONE IOSTANDARD LVCMOS33} [get_ports clk]\n');
  assert.deepEqual(m.clocks.map(c => [c.net, c.period]), [['clk', 5]]);
  assert.deepEqual(m.assignments, { clk: { loc: 'W5', iostandard: 'LVCMOS33' } });
  assert.deepEqual(m.other, ['set_property -dict { IN_TERM NONE } [get_ports clk]']);
  // (written again and read again: the same model)
  assert.deepEqual(readXdc(writeXdc(m).text).other, m.other);
  assert.throws(() => readXdc('\nset_property DRIVE \\\n x [get_ports clk]\n'), /^Error: line 2: DRIVE x: a number of mA$/);
});

test('#9400 #9405 nextpnrXdc: each command not read said; a pin on two ports given back', () => {
  const r = nextpnrXdc(readXdc('set_property PACKAGE_PIN U16 [get_ports {a}]\nset_property PACKAGE_PIN U16 [get_ports {b}]\nset_false_path -from [get_ports a]\nset_property CFGBVS VCCO [current_design]\n'),
    [{ name: 'a' }, { name: 'b' }], 'top.xdc');
  assert.deepEqual(r.warnings, ['top.xdc: "set_false_path -from [get_ports a]" is not read by the Silinx toolchain: it changes nothing.']);
  assert.deepEqual(r.shared, [{ pin: 'U16', ports: ['a', 'b'] }]);
});

test('#9401 the Nexus: the keys nextpnr-nexus does not write, port by port; no DRIVE offered', () => {
  const pins = F.PDC.read('ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=UP SLEWRATE=FAST GLITCHFILTER=ON DRIVE=4 OPENDRAIN=ON} [get_ports {led}]\n').assignments;
  assert.deepEqual(nexusUnwritten(pins, [{ name: 'clk' }, { name: 'led' }]), ["the port led's DRIVE=4 is not applied: nextpnr-nexus does not write it.",
    "the port led's OPENDRAIN=ON is not applied: nextpnr-nexus does not write it."]);
  assert.equal(PIN_ATTRS.pdc.drive, null);
});

test('#9403 the UCF: a PERIOD with a jitter, a priority, a HIGH or LOW time is a clock, written again whole; a derived one is kept', () => {
  const ts = spec => parseUcf(`NET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" ${spec};\n`);
  for (const [spec, want] of [['20 ns HIGH 50% INPUT_JITTER 200 ps', { period: 20, duty: 50, jitter: '200 ps' }], ['20 ns HIGH 8 ns', { period: 20, duty: 40 }],
    ['20 ns LOW 5 ns INPUT_JITTER 1 ns PRIORITY 2', { period: 20, duty: 75, jitter: '1 ns', priority: 2 }]]) {
    const m = ts(spec);
    assert.deepEqual(m.clocks, [{ net: 'clk', name: 'TS_clk', tnm: 'clk', ...want }], spec);
    assert.deepEqual(m.other, [], spec);
    assert.deepEqual(parseUcf(generateUcf(m)).clocks, m.clocks, spec);
  }
  assert.deepEqual(ts('20 ns HIGH 30 ns').clocks, []);   // (longer than the period)
  assert.deepEqual(ts('TS_x / 2').clocks, []);
  const ports = [{ name: 'clk', dir: 'in', width: 1 }];
  assert.deepEqual(checkUcf('NET "clk" LOC = "B8";\nNET "clk" PERIOD = 20 ns HIGH 8 ns;\n', { ports }).filter(d => /PERIOD/.test(d.message)), []);
});

const SRC = 'module top(input clk, input clk2, output [1:0] led); wire c = clk; reg q = 0, p = 0; reg [31:0] a = 1, b = 3; always @(posedge c) q <= !q; always @(posedge clk2) begin a <= a + b; b <= b * a + p; p <= q; end assign led = {b[31], q}; endmodule';
async function build(spec, nextpnr, ucf, extra = {}, src = SRC) {
  const log = [], files = {};
  const r = await F.runFlow({ top: 'top', steps: ['synth', 'translate', 'par'], ...spec }, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: src }],
    ucf, ucfName: 'top.x', yosys: F.yosysNode, nextpnr, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save() {}, ...extra });
  return { r, log, warnings: log.filter(l => /^WARNING/.test(l)) };
}
const PORTS = ['clk', 'clk2', 'led[0]', 'led[1]'];
const LOST = 'WARNING:Place - the clock nosuch (create_clock in top.x) is on nosuch, which is no port of the design: it constrains nothing.';

test('#9402 #9404 the Nexus: each clock against its own period, one of an alias too; a clock of no port said, its frequency no one\'s target', async () => {
  const pins = PORTS.map((n, i) => `ldc_set_location -site {${['L13', 'N14', 'E17', 'F13'][i]}} [get_ports {${n}}]\nldc_set_port -iobuf {IO_TYPE=LVCMOS33} [get_ports {${n}}]\n`).join('');
  const { r, warnings } = await build({ family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, { crosslinknx: F.nextpnrNexusNode() },
    `${pins}create_clock -period 1 [get_ports clk]\ncreate_clock -period 80 [get_ports clk2]\ncreate_clock -period 0.5 [get_ports nosuch]\n`);
  assert.ok(r.ok, r.error);
  assert.deepEqual(warnings, [LOST]);
  assert.deepEqual(r.report.par.fmax.map(f => f.constraint).sort((a, b) => a - b), [12.5, 1000]);
  // (clk2, the slow one, does not reach clk's 1000 MHz, nextpnr's target of both: met all the same, nextpnr's FAIL of it not repeated)
  assert.ok(r.report.par.fmax.find(f => f.constraint === 12.5).achieved < 1000);
  assert.equal(r.report.par.constraintsMet, true);
});

for (const [id, spec, tool, cons] of [
  ['gowin', { family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, () => ({ gowin: F.nextpnrGowinNode() }),
    `${PORTS.map((n, i) => `IO_LOC "${n}" ${['52', '25', '10', '11'][i]};\n`).join('')}// create_clock -period 10 [get_ports {nosuch}]\n`],
  ['gatemate', { family: 'gatemate', device: 'ccgm1a1', pkg: 'fbga324' }, () => ({ gatemate: F.nextpnrGatemateNode() }),
    `${PORTS.map((n, i) => `Net "${n}" Loc = "${['IO_SB_A8', 'IO_EB_B0', 'IO_EB_B1', 'IO_EB_B2'][i]}";\n`).join('')}# create_clock -period 10 [get_ports {nosuch}]\n`]]) {
  test(`#9404 the ${id}: a clock on no port of the design is said, and constrains nothing`, async () => {
    const { r, warnings } = await build(spec, tool(), cons);
    assert.ok(r.ok, r.error);
    assert.deepEqual(warnings, [LOST]);
    assert.ok(r.report.par.fmax.length && r.report.par.fmax.every(f => f.constraint === null));
  });
}

test('#9405 the 7-series: one pin on two ports is an error naming them', async () => {
  const xdc = PORTS.map((n, i) => `set_property -dict {PACKAGE_PIN ${['W5', 'V17', 'U16', 'U16'][i]} IOSTANDARD LVCMOS33} [get_ports {${n}}]\n`).join('');
  const { r, warnings } = await build({ family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, { xc7: F.nextpnrXc7Node() }, xdc, { bitDb: () => F.loadBitDbXc7('xc7a35tcpg236-1') },
    'module top(input clk, input clk2, output [1:0] led); reg q = 0; always @(posedge clk) q <= !q ^ clk2; assign led = {2{q}}; endmodule');
  assert.equal(r.ok, false);
  assert.match(r.error, /the pin U16 is given to 2 ports: led\[0\], led\[1\]$/);
  assert.deepEqual(warnings, []);
});

test('#9403 the Spartan-3E: the jitter not counted and a derived PERIOD are said, the clock\'s period read', async () => {
  const { r, log, warnings } = await build({ steps: ['synth', 'translate'], family: 'spartan3e', device: 'xc3s100e', pkg: 'cp132', speed: '-4' }, {},
    'NET "clk" TNM_NET = "clk";\nTIMESPEC "TS_clk" = PERIOD "clk" 20 ns HIGH 8 ns INPUT_JITTER 200 ps;\nNET "clk2" TNM_NET = "clk2";\nTIMESPEC "TS_clk2" = PERIOD "clk2" TS_clk / 2;\n');
  assert.ok(r.ok, r.error);
  assert.ok(log.some(l => /, 1 PERIOD constraint\(s\)\.$/.test(l)));
  assert.deepEqual(warnings, ['WARNING:Translate - the INPUT_JITTER 200 ps of the clock clk is not applied: the timing analysis counts no jitter.',
    'WARNING:Translate - top.x: "TIMESPEC "TS_clk2" = PERIOD "clk2" TS_clk / 2" is not read by the Silinx toolchain: it constrains nothing.']);
});
