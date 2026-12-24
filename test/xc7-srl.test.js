// Shift registers of more than 32 stages on the 7-series (#10354): nextpnr's xilinx does not connect an SRLC32E's Q31, by which
// Yosys joins their cells, and stopped on "No wire found for port Q31". Stage 31 is read from a Q at the address 31 instead
// (packages/silinx-fpga/src/xc7-srl.js). Each register is synthesized, placed and routed, and its model after place and route
// (core/xc7-routed.js, Silinx's UNISIM models) simulated beside its source, every output compared at every cycle: 33 to 70 bits
// read at one place and at two, and 64 and 128 bits read at a variable address, to the bitstream on the Artix-7 and on a Zynq. A
// cell read at a wrong address is seen by the same comparison.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runOpenFlow } from '../core/flow-ide.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { primitiveSources } from '../core/unisim.js';
import { routedModel } from '../core/flow-models-nextpnr.js';
import { yosysNode, nextpnrXc7Node, loadBitDbXc7 } from '../packages/silinx-fpga/src/node.js';
import { xc7Srl31 } from '../packages/silinx-fpga/src/xc7-srl.js';

const ARTIX = { device: 'xc7a35t', pkg: 'cpg236', part: 'xc7a35tcpg236-1' }, ZYNQ = { device: 'xc7z020', pkg: 'clg400', part: 'xc7z020clg400-1' };
const pins = list => Object.entries(list).map(([port, loc]) => `set_property -dict { PACKAGE_PIN ${loc} IOSTANDARD LVCMOS33 } [get_ports {${port}}]\n`).join('');
const bus = (name, locs) => Object.fromEntries(locs.split(' ').map((l, k) => [`${name}[${k}]`, l]));
const SWITCHES = 'V17 V16 W16 W17 W15 V15 W14 W13 V2 T3 T2 R3 W2 U1 T1 R2', LEDS = 'U16 E19 U19 V19 W18 U15 U14 V14 V13 V3 W3 U3 P3 N3 P1 L1';
const clock = (port, ns) => `create_clock -period ${ns} -name clk [get_ports ${port}]\n`;

const nextpnr = () => { const n = nextpnrXc7Node(); delete n.runApart; return { xc7: n }; };
// a flow on a Verilog source: { r, log, files, netlist }; netlist: another given to nextpnr in place of the synthesis's
async function flow(text, { chip = ARTIX, xdc, steps = ['synth', 'translate', 'par'], netlist = null }) {
  const files = {}, log = [];
  if (netlist) files['open/top.json'] = netlist;
  const r = await runOpenFlow({ top: 'top', family: 'artix7', speed: '-1', ...chip, steps: netlist ? steps.filter(s => s !== 'synth') : steps }, { log: l => log.push(l), sources: () => [{ path: 'src/top.v', lang: 'verilog', text }],
    ucf: xdc, ucfName: 'top.xdc', yosys: yosysNode, nextpnr: nextpnr(), bitDb: () => loadBitDbXc7(chip.part), write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save() {} });
  return { r, log, files, netlist: files['open/top.json'] };
}
const cellsOf = text => Object.values(JSON.parse(text).modules).find(m => Number(m.attributes?.top)).cells;
// the SRLC32Es of a netlist whose Q31 something reads
const cascades = text => {
  const all = Object.values(cellsOf(text)), read = new Set(all.flatMap(c => Object.entries(c.connections).filter(([p]) => c.port_directions[p] !== 'output').flatMap(([, b]) => b)));
  return all.filter(c => c.type === 'SRLC32E' && read.has(c.connections.Q31?.[0])).length;
};
const said = log => log.filter(l => /WARNING|ERROR/.test(l));

/** The routed design beside its source for a number of cycles, its inputs a pseudo-random sequence: the cycles compared, those
 *  that differ, and those with an output at 1 (a comparison of zeros proves nothing). inputs: { name: width }, but clk. */
async function compare(source, routed, inputs, outputs, cycles) {
  const net = { path: 'gate.v', lang: 'verilog', text: await routedModel(routed, { family: 'artix7', run: yosysNode, name: 'gate' }) };
  const ports = Object.keys(inputs).map(n => `.${n}(${n})`).join(', ');
  const tb = `module tb; reg clk = 0; ${Object.entries(inputs).map(([n, w]) => `reg [${w - 1}:0] ${n} = 0;`).join(' ')} wire [${outputs - 1}:0] want, got;
  top u_want (.clk(clk), ${ports}, .so(want)); gate u_got (.clk(clk), ${ports}, .so(got));
  reg [62:0] l = 63'h2545F4914F6CDD1D; integer i, k, bad = 0, ones = 0;
  initial begin
    for (i = 0; i < ${cycles}; i = i + 1) begin
      for (k = 0; k < 31; k = k + 1) l = {l[61:0], l[62] ^ l[61]};
      {${Object.keys(inputs).join(', ')}} = l[62:20];
      #3 clk = 1; #3 if (want !== got) bad = bad + 1; if (|want) ones = ones + 1; clk = 0; #4;
    end
    $display("%0d %0d %0d", i, bad, ones);
  end
endmodule
`;
  const own = [net, { path: 'top.v', lang: 'verilog', text: source }, { path: 'tb.v', lang: 'verilog', text: tb }], lib = compile([...primitiveSources(own), ...own]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].map(x => `${x.file}:${x.line} ${x.message}`), []);
  const s = new Simulator(d);
  for (const sig of d.signals) sig.wave = null;
  s.run((cycles + 10) * 1e4);
  assert.deepEqual(s.log.filter(e => e.kind === 'warning' || e.kind === 'error').map(e => e.text), []);
  const [n, bad, ones] = s.log.at(-1).text.trim().split(' ').map(Number);
  assert.equal(n, cycles);
  return { bad, ones };
}

// registers of their own data, each read at its places, up to 16 in a design (the Basys 3's switches and LEDs)
const fixed = list => `module top(input clk, input [${list.length - 1}:0] si, output reg [${list.length - 1}:0] so);
${list.map(([n, taps], k) => `  reg [${n - 1}:0] r${k} = 0;\n  always @(posedge clk) begin r${k} <= {r${k}[${n - 2}:0], si[${k}]}; so[${k}] <= ${taps.map(t => `r${k}[${t}]`).join(' ^ ')}; end`).join('\n')}
  initial so = 0;
endmodule
`;
const xdcOf = n => pins({ clk: 'W5', ...bus('si', SWITCHES.split(' ').slice(0, n).join(' ')), ...bus('so', LEDS.split(' ').slice(0, n).join(' ')) }) + clock('clk', 10);
const lengths = Array.from({ length: 38 }, (_, i) => 33 + i);
const all = [...lengths.map(n => [n, [n - 1]]), ...lengths.map(n => [n, [n - 1, 5]])];

for (let k = 0; k < all.length; k += 16) {
  const list = all.slice(k, k + 16), name = ([n, t]) => `${n} at ${t.join(' and ')}`;
  test(`#10354 shift registers of ${name(list[0])} to ${name(list.at(-1))}: routed with no warning, no Q31 read, equal to their source`, { timeout: 300000 }, async () => {
    const text = fixed(list), { r, log, files, netlist } = await flow(text, { xdc: xdcOf(list.length) });
    assert.ok(r.ok, log.slice(-5).join('\n'));
    assert.deepEqual(said(log), []);
    assert.ok(cascades(netlist) > 0, 'Yosys joins some of them by Q31');
    const given = xc7Srl31(netlist);
    assert.deepEqual([cascades(given.text), given.added], [0, 0]);
    // (a fixed length takes no cell more)
    assert.equal(Object.keys(cellsOf(given.text)).length, Object.keys(cellsOf(netlist)).length);
    const c = await compare(text, files['open/routed.json'], { si: list.length }, list.length, 200);
    assert.equal(c.bad, 0);
    assert.ok(c.ones > 100, `${c.ones} cycles with an output at 1`);
  });
}

// a register read at a variable address, shifted on each clock edge: its Q is taken, so stage 31 has a cell of its own (the output
// always on the rising one)
const variable = (bits, edge = 'posedge') => { const w = Math.log2(bits); return `module top(input clk, input si, input en, input [${w - 1}:0] a, output reg so);
  reg [${bits - 1}:0] r = 0;
  initial so = 0;
  always @(${edge} clk) if (en) r <= {r[${bits - 2}:0], si};
  always @(posedge clk) so <= r[a];
endmodule
`; };
const BASYS = w => pins({ clk: 'W5', si: 'V17', en: 'V16', so: 'U16', ...bus('a', SWITCHES.split(' ').slice(2, 2 + w).join(' ')) }) + clock('clk', 10);
const ARTY_Z7 = w => pins({ clk: 'H16', si: 'M20', en: 'M19', so: 'R14', ...bus('a', 'Y18 Y19 Y16 Y17 U18 U19 W18'.split(' ').slice(0, w).join(' ')) }) + clock('clk', 10);
const ADDED = n => `${n} SRLC32E(s) added: nextpnr does not connect a shift register's cascade output (Q31), so where its Q is read too a second one gives stage 31.`;

for (const [where, bits, edge, added, options] of [
  ['the Artix-7', 64, 'posedge', 1, { xdc: BASYS(6), steps: ['synth', 'translate', 'par', 'bitgen'] }],
  ['the Artix-7', 64, 'negedge', 1, { xdc: BASYS(6) }],
  ['the Artix-7', 128, 'posedge', 3, { xdc: BASYS(7) }],
  ['the Zynq-7000', 128, 'posedge', 3, { chip: ZYNQ, xdc: ARTY_Z7(7), steps: ['synth', 'translate', 'par', 'bitgen'] }],
]) {
  test(`#10354 ${bits} bits read at a variable address on ${where}, ${edge}: ${added} cell(s) more, said; equal to the source, no warning`, { timeout: 300000 }, async () => {
    const text = variable(bits, edge), { r, log, files, netlist } = await flow(text, options);
    assert.ok(r.ok, log.slice(-5).join('\n'));
    assert.deepEqual(said(log), []);
    assert.deepEqual(log.filter(l => /SRLC32E/.test(l)), [ADDED(added)]);
    const given = xc7Srl31(netlist);
    assert.deepEqual([cascades(netlist), cascades(given.text), given.added], [added, 0, added]);
    // (each LUT that is a shift register, in the FASM: the netlist's and those added)
    const srl = Object.values(cellsOf(netlist)).filter(c => /^SRL/.test(c.type)).length + added;
    assert.equal(files['open/routed.fasm'].match(/^\S+LUT\.SRL$/gm)?.length, srl);
    assert.deepEqual(JSON.parse(files['open/nextpnr-report.json']).untimedBlocks, { shiftRegisters: srl });
    if (options.steps) assert.ok(files['top.bit']?.length > 1e6, 'the bitstream');
    const w = Math.log2(bits), c = await compare(text, files['open/routed.json'], { si: 1, en: 1, a: w }, 1, 1500);
    assert.equal(c.bad, 0);
    assert.ok(c.ones > 400, `${c.ones} cycles with the output at 1`);
  });
}

test('#10354 the control: stage 31 read at the address 30 routes too, and the comparison sees it, at a fixed and at a variable address', { timeout: 300000 }, async () => {
  for (const [text, xdc, inputs, cycles] of [[fixed([[40, [39]]]), xdcOf(1), { si: 1 }, 200], [variable(64), BASYS(6), { si: 1, en: 1, a: 6 }, 1500]]) {
    const { netlist } = await flow(text, { xdc, steps: ['synth'] });
    const j = JSON.parse(xc7Srl31(netlist).text);
    let wrong = 0;
    for (const c of Object.values(Object.values(j.modules).find(m => Number(m.attributes?.top)).cells)) if (c.type === 'SRLC32E' && c.connections.A.join('') === '11111') { c.connections.A = ['0', '1', '1', '1', '1']; wrong++; }
    assert.equal(wrong, 1);
    const { r, log, files } = await flow(text, { xdc, netlist: JSON.stringify(j) });
    assert.ok(r.ok, log.slice(-5).join('\n'));
    assert.ok((await compare(text, files['open/routed.json'], inputs, 1, cycles)).bad > cycles / 10);
  }
});

test('#10354 an SRLC32E of the design\'s own whose Q31 nothing reads, though a net is on it: routed as it is, no warning', { timeout: 300000 }, async () => {
  const text = `module top(input clk, input si, output so);
  wire nc;
  SRLC32E u (.D(si), .CE(1'b1), .CLK(clk), .A(5'd9), .Q(so), .Q31(nc));
endmodule
`;
  const { r, log, netlist } = await flow(text, { xdc: pins({ clk: 'W5', si: 'V17', so: 'U16' }) + clock('clk', 10) });
  assert.ok(r.ok, log.slice(-5).join('\n'));
  assert.deepEqual(said(log), []);
  assert.deepEqual(xc7Srl31(netlist), { text: netlist, added: 0 });
});

test('xc7Srl31: the text byte for byte with no Q31 read; the cell\'s own Q when free; else a second cell of the same pins, parameters and attributes but its place; a Q31 on a port', () => {
  const srl = (q, q31, more = {}) => ({ type: 'SRLC32E', parameters: { INIT: '1' }, attributes: { src: 'a.v:3', LOC: 'SLICE_X2Y3', BEL: 'A6LUT' }, port_directions: { A: 'input', CE: 'input', CLK: 'input', D: 'input', Q: 'output', Q31: 'output' },
    connections: { A: [20, '0', '0', '0', '0'], CE: ['1'], CLK: [2], D: [3], Q: q, Q31: q31, ...more } });
  const lut = bit => ({ type: 'LUT1', port_directions: { I0: 'input', O: 'output' }, connections: { I0: [bit], O: [99] } });
  const doc = (cells, ports = {}) => JSON.stringify({ modules: { top: { attributes: { top: '1' }, ports, cells } } }, null, 1);
  const of = (cells, ports) => { const r = xc7Srl31(doc(cells, ports)); return { added: r.added, cells: JSON.parse(r.text).modules.top.cells }; };
  for (const same of [doc({ l: lut(4) }), doc({ s: srl([4], [5]), l: lut(4) }), doc({ s: srl([4], []), l: lut(4) })]) assert.deepEqual(xc7Srl31(same), { text: same, added: 0 });
  const ones = ['1', '1', '1', '1', '1'];
  assert.deepEqual(of({ s: srl([4], [5]), l: lut(5) }), { added: 0, cells: { s: srl([5], [], { A: ones }), l: lut(5) } });
  // (both read: the second cell's name free, the place asked for the first's)
  const second = { ...srl([5], [], { A: ones }), attributes: { src: 'a.v:3' } };
  assert.deepEqual(of({ s: srl([4], [5]), s$q31: lut(4), l: lut(5) }), { added: 1, cells: { s: srl([4], []), s$q31: lut(4), l: lut(5), s$q31_: second } });
  assert.deepEqual(of({ s: srl([4], [5]) }, { so: { direction: 'output', bits: [5] } }), { added: 0, cells: { s: srl([5], [], { A: ones }) } });
});
