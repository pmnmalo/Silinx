// A pin that an instantiated pad cell drives and that the design reads directly too, on the families that a nextpnr places (#10899, #10787):
// each family's netlist does what its source does, the pin driven from outside too, and its nextpnr builds it; a pin with an input buffer and
// another reader is refused at the buffer's line. test/pad-readers.test.js has the Spartans'.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { runOpenFlow } from '../core/flow-ide.js';
import * as F from '../packages/silinx-fpga/src/node.js';
import { readThroughPads } from '../packages/silinx-fpga/src/pad-readers.js';
import { PAD_CELLS } from '../packages/silinx-fpga/src/pad-cells.js';
import { frontEnd, runSilinx, compareRuns, rng } from './diff-synth.js';

const xdc = (n, p) => `set_property -dict {PACKAGE_PIN ${p} IOSTANDARD LVCMOS33} [get_ports {${n}}]\n`;
const lpf = (n, p) => `LOCATE COMP "${n}" SITE "${p}";\nIOBUF PORT "${n}" IO_TYPE=LVCMOS33;\n`;
const trellis = {
  tri: (n, p) => `OBZ ${n} (.I(a), .T(t), .O(${p}));`, io: (n, p, o) => `BB ${n} (.I(a), .T(t), .B(${p}), .O(${o}));`, buf: (n, p, o) => `IB ${n} (.I(${p}), .O(${o}));`,
  type: 'TRELLIS_IO', was: 'IB', on: 0,
};
const ice40 = (type, n, p, more) => `SB_IO #(.PIN_TYPE(6'b${type})) ${n} (.PACKAGE_PIN(${p}), ${more});`;
const gates = {
  tri: (n, p) => `CC_TOBUF ${n} (.A(a), .T(t), .O(${p}));`, io: (n, p, o) => `CC_IOBUF ${n} (.A(a), .T(t), .IO(${p}), .Y(${o}));`, buf: (n, p, o) => `CC_IBUF ${n} (.I(${p}), .Y(${o}));`,
};
// each family's pad cells: tri (an output with an enable), io (bidirectional), buf (an input buffer, named `was` in the message), type: the
// cell that such a pin is built as; a device, its nextpnr, and the pins of a, t, b, io[0], io[1], r, s
const FAMILIES = {
  ecp5: { spec: { family: 'ecp5', device: 'lfe5u-25f', pkg: 'cabga381', speed: '-6' }, nextpnr: () => ({ ecp5: F.nextpnrEcp5Node() }), pins: ['G2', 'E8', 'D8', 'B2', 'C2', 'C1', 'D2'], at: lpf, ...trellis },
  machxo2: { spec: { family: 'machxo2', device: 'lcmxo2-1200ze', pkg: 'mg132', speed: '-1' }, nextpnr: () => ({ machxo2: F.nextpnrMachxo2Node() }), pins: ['C8', 'E3', 'F3', 'B1', 'C1', 'D1', 'E1'], at: lpf, ...trellis },
  crosslinknx: { spec: { family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, nextpnr: () => ({ crosslinknx: F.nextpnrNexusNode() }), pins: ['L13', 'N14', 'M14', 'E17', 'F13', 'G13', 'F14'],
    at: (n, p) => `ldc_set_location -site {${p}} [get_ports {${n}}]\n`, ...trellis, type: 'BB' },
  ice40: { spec: { family: 'ice40', device: 'ice40up5k', pkg: 'sg48' }, nextpnr: () => ({ ice40: F.nextpnrIce40Node() }), pins: ['2', '3', '4', '9', '10', '11', '12'], at: (n, p) => `set_io ${n} ${p}\n`,
    tri: (n, p) => ice40('101001', n, p, '.OUTPUT_ENABLE(~t), .D_OUT_0(a)'), io: (n, p, o) => ice40('101001', n, p, `.OUTPUT_ENABLE(~t), .D_OUT_0(a), .D_IN_0(${o})`), buf: (n, p, o) => ice40('000001', n, p, `.D_IN_0(${o})`),
    type: 'SB_IO', was: 'SB_IO', whole: true },
  gowin: { spec: { family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, nextpnr: () => ({ gowin: F.nextpnrGowinNode() }), pins: ['25', '26', '27', '28', '29', '30', '31'], at: (n, p) => `IO_LOC "${n}" ${p};\n`,
    tri: (n, p) => `TBUF ${n} (.I(a), .OEN(t), .O(${p}));`, io: (n, p, o) => `IOBUF ${n} (.I(a), .OEN(t), .IO(${p}), .O(${o}));`, buf: (n, p, o) => `IBUF ${n} (.I(${p}), .O(${o}));`, type: 'IOBUF', was: 'IBUF' },
  gatemate: { spec: { family: 'gatemate', device: 'ccgm1a1', pkg: 'fbga324' }, nextpnr: () => ({ gatemate: F.nextpnrGatemateNode() }), pins: ['IO_SB_A8', 'IO_EB_B0', 'IO_EB_A0', 'IO_EB_B1', 'IO_EB_B2', 'IO_EB_B3', 'IO_EB_B4'],
    at: (n, p) => `Net "${n}" Loc = "${p}";\n`, ...gates, type: 'CC_IOBUF', was: 'CC_IBUF' },
  artix7: { spec: { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, nextpnr: () => ({ xc7: F.nextpnrXc7Node() }), pins: ['W5', 'V17', 'V16', 'U16', 'E19', 'U19', 'V19'], at: xdc,
    tri: (n, p) => `OBUFT ${n} (.I(a), .T(t), .O(${p}));`, io: (n, p, o) => `IOBUF ${n} (.I(a), .T(t), .IO(${p}), .O(${o}));`, buf: (n, p, o) => `IBUF ${n} (.I(${p}), .O(${o}));`, type: 'IOBUF', was: 'IBUF',
    extra: { bitDb: () => F.loadBitDbXc7('xc7a35tcpg236-1') } },
};

const mod = (ports, body) => `module t(${ports});\n${body}\nendmodule\n`;
const sources = text => [{ path: 't.v', lang: 'verilog', text }];
async function flow(f, text, steps, constraints = '') {
  const files = {}, log = [];
  const r = await runOpenFlow({ top: 't', steps, ...f.spec }, { log: l => log.push(l), sources: () => sources(text), ucf: constraints, ucfName: 't.x', yosys: F.yosysNode, nextpnr: f.nextpnr(),
    write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save() {}, ...f.extra });
  return { r, files, log, warnings: log.filter(l => /^WARNING/.test(l)) };
}
const asText = d => (typeof d === 'string' ? d : new TextDecoder().decode(d));
/** The source and its netlist, 200 vectors, each pin of io (w) driven from outside too: their first difference. */
function differ(text, net, { w = 1, ins, outs, clocks = [] }) {
  const src = sources(text), v = n => (n > 1 ? `[${n - 1}:0] ` : ''), all = [...clocks, ...ins];
  const h = { path: 'h.v', lang: 'verilog', text: `module h(input ${all.join(', ')}, input ${v(w)}x, xen, output ${outs.join(', ')}, output ${v(w)}seen);
wire ${v(w)}io;\n${Array.from({ length: w }, (_, k) => (w > 1 ? `assign io[${k}] = xen[${k}] ? 1'bz : x[${k}];` : "assign io = xen ? 1'bz : x;")).join('\n')}\nassign seen = io;
t d (${[...all, 'io', ...outs].map(p => `.${p}(${p})`).join(', ')});\nendmodule` };
  const r = rng('pads'), bits = n => BigInt(Math.floor(r() * 2 ** n));
  const stim = Array.from({ length: 200 }, () => ({ ...Object.fromEntries(ins.map(i => [i, bits(1)])), x: bits(w), xen: bits(w) }));
  const run = s => { const f = frontEnd([...primitiveSources(s), ...s, h], 'h'); assert.ok(f.design, f.reason); return runSilinx(f.design, { clocks, sim: {}, stim, outs: [...outs, 'seen'], power: false }); };
  const rtl = run(src), got = run([{ path: 'n.v', lang: 'verilog', text: net }]);
  for (const o of outs) assert.equal(rtl.reduce((m, y) => m | ~y[o].x, 0n) & 1n, 1n, `${o} known at times`);
  return compareRuns(rtl, got, [...outs.map(o => [o, 1]), ['seen', w]]);
}

const FORMS = f => [
  ['an output with an enable, the pin copied to an output', mod('input a, t, inout io, output r', `${f.tri('x', 'io')}\nassign r = io;`), { ins: ['a', 't'], outs: ['r'] }],
  ['an output with an enable, the pin read by logic', mod('input a, t, b, inout io, output r', `${f.tri('x', 'io')}\nassign r = io ^ b;`), { ins: ['a', 't', 'b'], outs: ['r'] }],
  ['the pin an output of the design, written after its copy', mod('input a, t, output r, output io', `${f.tri('x', 'io')}\nassign r = io;`), { ins: ['a', 't'], outs: ['r'] }],
  ['such an output on a bit of a bus, in a module of its own, after its copy', `module d(input a, t, output p);\n${f.tri('x', 'p')}\nendmodule\n${mod('input a, t, b, output r, output [1:0] io', 'd k0 (a, t, io[0]);\nassign io[1] = b;\nassign r = io[0];')}`,
    { w: 2, ins: ['a', 't', 'b'], outs: ['r'] }],
  ['a bidirectional pad, its own output open, the pin copied', mod('input a, t, inout io, output r', `${f.io('x', 'io', '')}\nassign r = io;`), { ins: ['a', 't'], outs: ['r'] }],
  ['a bidirectional pad, its own output read, and the pin', mod('input a, t, b, inout io, output r, s', `${f.io('x', 'io', 's')}\nassign r = io ^ b;`), { ins: ['a', 't', 'b'], outs: ['r', 's'] }],
  ['the pin a clock', mod('input a, t, b, inout io, output reg r', `${f.tri('x', 'io')}\ninitial r = 0;\nalways @(posedge io) r <= ~r;`), null],
  ['a bit of a bus, the other driven by logic', mod('input a, t, b, inout [1:0] io, output r', `${f.tri('x', 'io[0]')}\nassign io[1] = b;\nassign r = io[0] ^ a;`), { w: 2, ins: ['a', 't', 'b'], outs: ['r'] }],
  ...(f.whole ? [] : [['an output with an enable and an input buffer', mod('input a, t, inout io, output r', `${f.tri('x', 'io')}\n${f.buf('y', 'io', 'r')}`), { ins: ['a', 't'], outs: ['r'] }]]),
];

for (const [id, f] of Object.entries(FAMILIES)) {
  test(`#10899 ${id}: what reads a pad cell's pin reads it through the pad, the netlist does what the source does`, { timeout: 600000 }, async () => {
    for (const [name, text, sim] of FORMS(f)) {
      const { r, files, warnings } = await flow(f, text, ['synth']);
      assert.ok(r.ok, `${name}: ${r.error}`);
      assert.deepEqual(warnings, [], name);
      const { cells, ports } = JSON.parse(asText(files['open/t.json'])).modules.t, x = cells.x ?? cells.k0_x;
      assert.deepEqual([x.type, cells.y], [f.type, undefined], name);
      const pads = Object.values(x.connections).flat().filter(b => ports.io.bits.includes(b));
      assert.equal(pads.length, 1, `${name}: the pad alone on its pin`);
      assert.equal(Object.entries(cells).filter(([, c]) => Object.values(c.connections).flat().includes(pads[0])).length, 1, name);
      if (sim) assert.equal(differ(text, asText(files['open/t_yosys.v']), sim), null, name);
    }
  });

  test(`#10899 ${id}: such pins built by its nextpnr, no warning`, { timeout: 600000 }, async () => {
    const text = mod('input a, t, b, inout [1:0] io, output r, s', `${f.tri('x', 'io[0]')}\n${f.io('z', 'io[1]', '')}\nassign r = io[0] ^ b;\nassign s = io[1];`);
    const { r, warnings } = await flow(f, text, ['synth', 'translate', 'par'], ['a', 't', 'b', 'io[0]', 'io[1]', 'r', 's'].map((n, k) => f.at(n, f.pins[k])).join(''));
    assert.ok(r.ok, r.error);
    assert.deepEqual(warnings, []);
  });

  test(`#10787 ${id}: a pin with an input buffer and another reader is refused at the buffer's line; the buffer alone is built`, { timeout: 300000 }, async () => {
    const refused = await flow(f, mod('input a, b, output r, s', `assign r = a ^ b;\n${f.buf('u', 'a', 's')}`), ['synth']);
    assert.equal(refused.r.ok, false);
    assert.equal(refused.r.error, `synthesis failed: Port <a> has illegal connections. This port is connected to an input buffer (u, ${f.was}) and other components: read the output of the buffer (line 3)`);
    const good = await flow(f, mod('input a, b, output r, s', `wire n;\n${f.buf('u', 'a', 'n')}\nassign r = n ^ b;\nassign s = n;`), ['synth']);
    assert.ok(good.r.ok, good.r.error);
    assert.deepEqual(good.warnings, []);
  });
}

test('#10899 7-series: the two halves of a pad with two I/O standards, a warning; an input buffer beside a bidirectional pad, refused', { timeout: 300000 }, async () => {
  const f = FAMILIES.artix7, two = mod('input a, t, inout io, output r', 'OBUFT #(.IOSTANDARD("LVCMOS33")) x (.I(a), .T(t), .O(io));\nIBUF #(.IOSTANDARD("LVTTL")) y (.I(io), .O(r));');
  const { r, warnings } = await flow(f, two, ['synth']);
  assert.ok(r.ok, r.error);
  assert.deepEqual(warnings, ['WARNING:Synthesis - Port <io>: its two buffers are one pad, with two I/O standards: LVCMOS33 (x) is kept, LVTTL (y) is not, unless the XDC gives one (line 3)']);
  const both = await flow(FAMILIES.gatemate, mod('input a, t, inout io, output r, s', `${gates.io('x', 'io', 's')}\n${gates.buf('y', 'io', 'r')}`), ['synth']);
  assert.equal(both.r.error, 'synthesis failed: Port <io>: the CC_IBUF y is beside a CC_IOBUF, x, which has an input buffer of its own: read the Y of x (line 3)');
});

test('#10899 iCE40: a pad whose own input goes through a register, its pin read directly too, is refused', { timeout: 300000 }, async () => {
  const text = mod('input a, t, c, b, inout io, output r, s', "SB_IO #(.PIN_TYPE(6'b101000)) x (.PACKAGE_PIN(io), .INPUT_CLK(c), .OUTPUT_ENABLE(~t), .D_OUT_0(a), .D_IN_0(s));\nassign r = io ^ b;");
  const { r } = await flow(FAMILIES.ice40, text, ['synth']);
  assert.equal(r.error, 'synthesis failed: Port <io> is read directly beside x (SB_IO), whose own input has a register or a latch (PIN_TYPE): read the pin through x alone (line 2)');
});

test('#10899 iCE40: two SB_IO on one pin are refused, by Check Syntax and by the netlist step: neither is half a pad', () => {
  const f = FAMILIES.ice40, text = mod('input a, t, inout io, output r', `${f.tri('x', 'io')}\n${f.buf('y', 'io', 'r')}`);
  assert.deepEqual(flowFrontEnd(sources(text), 't').errors, ['t.v:3 Multi-source in Unit <t> on signal <io>; this signal is connected to multiple drivers (lines 2 and 3).']);
  const io = (type, more) => ({ type: 'SB_IO', parameters: { PIN_TYPE: type }, port_directions: { PACKAGE_PIN: 'inout' }, connections: { PACKAGE_PIN: [2], ...more } });
  const net = { modules: { t: { ports: { io: { direction: 'inout', bits: [2] } }, netnames: {}, cells: { x: io('101001', { D_OUT_0: [3] }), y: io('000000', { D_IN_0: [4], INPUT_CLK: [5] }) } } } };
  assert.throws(() => readThroughPads(net, 't', () => null, PAD_CELLS.ice40), /^Error: Port <io> has illegal connections\. This port is connected to an input buffer \(y, SB_IO\) and other components/);
});

test('#10788 ECP5 and MachXO2: a TRELLIS_IO of the design is built, by name and by position; its nextpnr\'s own pins, connected, are an error', { timeout: 600000 }, async () => {
  for (const id of ['ecp5', 'machxo2']) {
    const f = FAMILIES[id], text = body => mod('input a, t, inout io, output r', body);
    for (const body of ['TRELLIS_IO #(.DIR("BIDIR")) x (.I(a), .T(t), .O(r), .B(io));', 'TRELLIS_IO #(.DIR("BIDIR")) x (io, r, a, t);']) {
      const { r, files, log, warnings } = await flow(f, text(body), ['synth', 'translate', 'par'], [['a', 0], ['t', 1], ['io', 3], ['r', 5]].map(([n, k]) => f.at(n, f.pins[k])).join(''));
      assert.ok(r.ok, `${id}: ${r.error}\n${log.slice(-6).join('\n')}`);
      assert.deepEqual(warnings, []);
      assert.equal(differ(text(body), asText(files['open/t_yosys.v']), { ins: ['a', 't'], outs: ['r'] }), null);
    }
    const { r } = await flow(f, text('TRELLIS_IO #(.DIR("BIDIR")) x (.I(a), .T(t), .O(r), .B(io), .IOLTO(a));'), ['synth']);
    assert.match(r.error, /^synthesis failed: Yosys failed/);
  }
});
