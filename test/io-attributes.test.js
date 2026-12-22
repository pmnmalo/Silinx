// The I/O attributes of nextpnr's families (packages/silinx-fpga/src/nextpnr-ports.js bitConstraints, open-flow-xc7.js
// nextpnrXdc): one given to a whole bus or a pattern is each bit's, the last statement on a port winning, a pin on several ports
// and a pattern of no port said (#9384), on each family the routed design the same as with the bits written one by one; the
// 7-series' PULLTYPE, DRIVE and SLEW in nextpnr's FASM, a drive it does not write said (#9383).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../packages/silinx-fpga/src/node.js';
import { bitConstraints } from '../packages/silinx-fpga/src/nextpnr-ports.js';
import { nextpnrXdc } from '../packages/silinx-fpga/src/open-flow-xc7.js';
import { readXdc } from '../packages/silinx-fpga/src/xdc.js';
import { constraintsDiagnostics } from '../core/constraints-check.js';

const BITS = [{ name: 'clk', bit: 'clk[0]' }, { name: 'btn', bit: 'btn[0]' }, { name: 'led[0]' }, { name: 'led[1]' }];

test('#9384 bitConstraints: a bus and a pattern are their bits, the last statement wins, a one-bit bus by its bit\'s name', () => {
  const st = (net, attrs) => ({ net, attrs });
  const r = bitConstraints({ assignments: {}, clocks: [], netStatements: [st('led[0]', { loc: 'A1', drive: 4 }), st('led', { iostandard: 'LVCMOS33', drive: 8 }), st('led[1]', { drive: 12 }),
    st('btn[*]', { pull: 'up' }), st('nosuch', { loc: 'B1' })] }, BITS, 'top.lpf');
  assert.deepEqual(r.model.assignments, { 'led[0]': { loc: 'A1', iostandard: 'LVCMOS33', drive: 8 }, 'led[1]': { iostandard: 'LVCMOS33', drive: 12 }, btn: { pull: 'up' }, nosuch: { loc: 'B1' } });
  assert.deepEqual(r.warnings, []);
  // the format's own attributes, key by key; a model with no statements: its assignments
  assert.deepEqual(bitConstraints({ assignments: { led: { lpf: { OPENDRAIN: 'ON' } }, 'led[1]': { lpf: { HYSTERESIS: 'ON' } } } }, BITS).model.assignments,
    { 'led[0]': { lpf: { OPENDRAIN: 'ON' } }, 'led[1]': { lpf: { OPENDRAIN: 'ON', HYSTERESIS: 'ON' } } });
});

test('#9481 the formats whose model keeps attributes of its own, joined key by key: the LPF, the PDC, the CST and the CCF, no other', () => {
  // (a port with attributes Silinx knows and some it does not, in every format)
  const texts = { lpf: 'IOBUF PORT "a" IO_TYPE=LVCMOS33 HYSTERESIS=ON;\n', pdc: 'ldc_set_port -iobuf {IO_TYPE=LVCMOS33 OPENDRAIN=ON} [get_ports a]\n',
    cst: 'IO_PORT "a" IO_TYPE=LVCMOS33 HYSTERESIS=ON;\n', ccf: 'Net "a" Loc = "IO_SB_A8" | SCHMITT_TRIGGER=true;\n', pcf: 'set_io -pullup yes -pullup_resistor 10K a 3\n',
    xdc: 'set_property PACKAGE_PIN W5 [get_ports a]\nset_property OFFCHIP_TERM NONE [get_ports a]\n',
    qsf: 'set_location_assignment PIN_A1 -to a\nset_instance_assignment -name SLEW_RATE 1 -to a\n', ucf: 'NET "a" LOC = "B8" | IBUF_DELAY_VALUE = 3;\n' };
  assert.deepEqual(Object.keys(texts).sort(), F.CONSTRAINTS_FORMATS.map(f => f.id).sort());
  const own = Object.entries(texts).filter(([id, t]) => {
    const { a } = (id === 'ucf' ? F.parseUcf(t) : F[id.toUpperCase()].read(t)).assignments;
    assert.ok(a, id);
    return Object.values(a).some(v => v && typeof v === 'object');
  }).map(([id]) => id);
  assert.deepEqual(own, ['lpf', 'pdc', 'cst', 'ccf']);
});

test('#9384 bitConstraints: one pin on several ports, and a pattern of no port, are said and not applied', () => {
  const r = bitConstraints({ assignments: { 'led[*]': { loc: 'A1', pull: 'up' }, 'sw[*]': { pull: 'up' } } }, BITS, 'top.lpf');
  assert.deepEqual(r.model.assignments, { 'led[0]': { pull: 'up' }, 'led[1]': { pull: 'up' } });
  assert.deepEqual(r.warnings, ['the pin A1 is given to led[*] (in top.lpf), 2 ports: it is not applied. Give each port its own.',
    'sw[*] (in top.lpf) is no port of the design: its constraints change nothing.']);
});

test('#9384 Check Constraints: a bus and a pattern of the top\'s ports are ports; a pattern that matches none is not', () => {
  const ports = [{ name: 'led', width: 2, msb: 1, lsb: 0 }];
  assert.deepEqual(constraintsDiagnostics('xdc', 'set_property SLEW FAST [get_ports {led[*]}]\nset_property DRIVE 4 [get_ports led]\n', { ports }), []);
  assert.deepEqual(constraintsDiagnostics('xdc', 'set_property SLEW FAST [get_ports {sw[*]}]\n', { ports }).map(d => [d.severity, d.line, /sw\[\*\]: the top has no such port$/.test(d.message)]), [['warning', 1, true]]);
});

const drive = (standard, mA) => nextpnrXdc(readXdc(`set_property -dict {PACKAGE_PIN U16 IOSTANDARD ${standard} DRIVE ${mA}} [get_ports clk]`), [{ name: 'clk' }]);
test('#9383 nextpnrXdc: PULLTYPE, DRIVE and SLEW written; the drives nextpnr does not write said', () => {
  const r = nextpnrXdc(readXdc('set_property -dict {PACKAGE_PIN U16 IOSTANDARD LVCMOS33 PULLTYPE PULLDOWN DRIVE 4 SLEW FAST} [get_ports clk]'), [{ name: 'clk' }]);
  assert.equal(r.text, 'set_property -dict {PACKAGE_PIN U16 IOSTANDARD LVCMOS33 PULLTYPE PULLDOWN DRIVE 4 SLEW FAST} [get_ports {clk}]\n');
  assert.deepEqual(r.warnings, []);
  for (const [standard, mA, written, warning] of [
    ['LVTTL', 16, 'DRIVE 16', null], ['LVCMOS25', 12, 'DRIVE 12', null],
    // (#9385: nextpnr's fork 0.8.0 writes them; said, or left to the default, before)
    ['LVCMOS33', 12, 'DRIVE 12', null], ['LVCMOS33', 16, 'DRIVE 16', null], ['LVTTL', 24, 'DRIVE 24', null], ['LVCMOS18', 24, 'DRIVE 24', null], ['LVCMOS12', 12, 'DRIVE 12', null],
    ['LVCMOS33', 24, null, "the port clk's DRIVE 24 is not applied: nextpnr-himbaechel writes LVCMOS33 at 4, 8, 12, 16 mA only; the pin keeps its default drive."],
    ['LVCMOS18', 6, null, "the port clk's DRIVE 6 is not applied: nextpnr-himbaechel writes LVCMOS18 at 4, 8, 12, 16, 24 mA only; the pin keeps its default drive."],
    ['SSTL135', 8, null, "the port clk's DRIVE 8 is not applied: SSTL135 has no drive strength to choose."]]) {
    const x = drive(standard, mA);
    assert.equal(/DRIVE \d+/.exec(x.text)?.[0] ?? null, written, `${standard} ${mA}`);
    assert.deepEqual(x.warnings, warning ? [warning] : [], `${standard} ${mA}`);
  }
});

const SRC = 'module top(input clk, input [1:0] sw, output [1:0] led); reg [1:0] q = 0; always @(posedge clk) q <= q + sw; assign led = q; endmodule';
const PORTS = ['clk', 'sw[0]', 'sw[1]', 'led[0]', 'led[1]'];
async function build(spec, nextpnr, constraints, extra = {}) {
  const log = [], files = {};
  const r = await F.runFlow({ top: 'top', steps: ['synth', 'translate', 'par'], ...spec }, { log: l => log.push(l), sources: () => [{ path: 'top.v', lang: 'verilog', text: SRC }],
    ucf: constraints, ucfName: 'top.x', yosys: F.yosysNode, nextpnr, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save() {}, ...extra });
  assert.ok(r.ok, `${r.error}\n${log.slice(-8).join('\n')}`);
  const routed = files['open/routed.config'] || files['open/routed.fasm'] || files['open/routed.cfg'] || files['open/routed.json'];
  return { routed: typeof routed === 'string' ? routed : new TextDecoder().decode(routed), warnings: log.filter(l => /^WARNING/.test(l)) };
}

const lpf = { pin: (n, p) => `LOCATE COMP "${n}" SITE "${p}";\n`, io: n => `IOBUF PORT "${n}" IO_TYPE=LVCMOS33 PULLMODE=UP DRIVE=4;\n` };
const FAMILIES = {
  ecp5: [{ family: 'ecp5', device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6' }, () => ({ ecp5: F.nextpnrEcp5Node() }), ['G2', 'E8', 'D8', 'B2', 'C2'], lpf],
  machxo2: [{ family: 'machxo2', device: 'lcmxo2-1200ze', pkg: 'mg132', speed: '-1' }, () => ({ machxo2: F.nextpnrMachxo2Node() }), ['C8', 'E3', 'F3', 'B1', 'C1'], lpf],
  crosslinknx: [{ family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, () => ({ crosslinknx: F.nextpnrNexusNode() }), ['L13', 'N14', 'M14', 'E17', 'F13'],
    { pin: (n, p) => `ldc_set_location -site {${p}} [get_ports {${n}}]\n`, io: n => `ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=UP SLEWRATE=FAST} [get_ports {${n}}]\n` }],
  gowin: [{ family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, () => ({ gowin: F.nextpnrGowinNode() }), ['52', '25', '26', '10', '11'],
    { pin: (n, p) => `IO_LOC "${n}" ${p};\n`, io: n => `IO_PORT "${n}" IO_TYPE=LVCMOS33 PULL_MODE=UP DRIVE=16;\n` }],
  gatemate: [{ family: 'gatemate', device: 'ccgm1a1', pkg: 'fbga324' }, () => ({ gatemate: F.nextpnrGatemateNode() }), ['IO_SB_A8', 'IO_EB_B0', 'IO_EB_A0', 'IO_EB_B1', 'IO_EB_B2'],
    { pin: (n, p) => `Net "${n}" Loc = "${p}";\n`, io: n => `Net "${n}" | SLEW=fast;\n` }],
};
for (const [id, [spec, tool, at, w]] of Object.entries(FAMILIES)) {
  test(`#9384 ${id}: led[*] and led give the routed design of led[0] and led[1] one by one, not that of no attribute`, async () => {
    const pins = PORTS.map((n, i) => w.pin(n, at[i])).join(''), go = names => build(spec, tool(), pins + names.map(w.io).join(''));
    const none = await go([]), bits = await go(['led[0]', 'led[1]']), pattern = await go(['led[*]']), bus = await go(['led']);
    assert.notEqual(bits.routed, none.routed);
    assert.equal(pattern.routed, bits.routed);
    assert.equal(bus.routed, bits.routed);
    for (const r of [none, bits, pattern, bus]) assert.deepEqual(r.warnings, []);
  });
}

test('#9383 #9384 7-series: a bus\'s pull, drive and slew in nextpnr\'s FASM, a bit\'s own after it, the drives not written said', async () => {
  const pins = PORTS.map((n, i) => `set_property PACKAGE_PIN ${['W5', 'V17', 'V16', 'U16', 'E19'][i]} [get_ports {${n}}]\n`).join('');
  const r = await build({ family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, { xc7: F.nextpnrXc7Node() },
    `${pins}set_property IOSTANDARD LVCMOS33 [get_ports *]\nset_property PULLTYPE PULLUP [get_ports sw]\nset_property PULLDOWN true [get_ports {sw[1]}]\n`
    + 'set_property -dict {DRIVE 4 SLEW FAST} [get_ports {led[*]}]\nset_property DRIVE 24 [get_ports {led[1]}]\n', { bitDb: () => F.loadBitDbXc7('xc7a35tcpg236-1') });
  const has = re => r.routed.split('\n').filter(l => re.test(l)).length;
  assert.deepEqual([has(/PULLTYPE\.PULLUP$/), has(/PULLTYPE\.PULLDOWN$/), has(/LVCMOS33_LVTTL\.DRIVE\.I4$/), has(/LVCMOS33_LVTTL\.DRIVE\.I12_I16$/), has(/LVTTL\.SLEW\.FAST$/)], [1, 1, 1, 1, 2]);
  assert.deepEqual(r.warnings, ["WARNING:Place - the port led[1]'s DRIVE 24 is not applied: nextpnr-himbaechel writes LVCMOS33 at 4, 8, 12, 16 mA only; the pin keeps its default drive."]);
});

test('#9385 7-series: each drive of LVCMOS33 and LVTTL in nextpnr\'s FASM as Project X-Ray\'s database names it, no warning', async () => {
  const BOTH = 'LVCMOS33_LVTTL.DRIVE.';
  const drives = async (standard, a, b) => {
    const pins = PORTS.map((n, i) => `set_property -dict {PACKAGE_PIN ${['W5', 'V17', 'V16', 'U16', 'E19'][i]} IOSTANDARD ${i < 3 ? 'LVCMOS33' : standard}} [get_ports {${n}}]\n`).join('');
    const r = await build({ family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, { xc7: F.nextpnrXc7Node() },
      `${pins}${a ? `set_property DRIVE ${a} [get_ports {led[0]}]\n` : ''}set_property DRIVE ${b} [get_ports {led[1]}]\n`, { bitDb: () => F.loadBitDbXc7('xc7a35tcpg236-1') });
    assert.deepEqual(r.warnings, [], `${standard} ${a} ${b}`);
    // (U16 is LIOB33_X0Y3's IOB_Y1, E19 LIOB33_X0Y43's)
    return ['LIOB33_X0Y3', 'LIOB33_X0Y43'].map(t => new RegExp(`^${t}\\.IOB_Y1\\.(\\S*DRIVE\\S*)`, 'm').exec(r.routed)?.[1]);
  };
  assert.deepEqual(await drives('LVCMOS33', null, 16), [`${BOTH}I12_I16`, 'LVCMOS33.DRIVE.I16']);
  assert.deepEqual(await drives('LVCMOS33', 12, 8), [`${BOTH}I12_I16`, `${BOTH}I12_I8`]);
  assert.deepEqual(await drives('LVTTL', 12, 16), [`${BOTH}I12_I8`, `${BOTH}I12_I16`]);
  assert.deepEqual(await drives('LVTTL', 24, 4), ['LVTTL.DRIVE.I24', `${BOTH}I4`]);
});
