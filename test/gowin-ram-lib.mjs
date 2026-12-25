// The Gowin's block RAMs routed and held to their source, for the tests of what Silinx changes in the netlist it gives nextpnr
// (#9864, #10551): `route` takes a Verilog module t through the flow to its routed design, with the netlist as Yosys wrote it (own) and
// as nextpnr was given it (given); `same` simulates the source and the routed design (Silinx's models of its cells) side by side.
import assert from 'node:assert/strict';
import { runFlow, yosysNode } from '../packages/silinx-fpga/src/node.js';
import { nextpnrGowinNode } from '../packages/silinx-fpga/src/nextpnr-gowin-node.js';
import { gowinRoutedCells } from '../core/gowin-routed.js';
import { routedVerilog } from '../core/netlist-verilog.js';
import { primitiveSources } from '../core/unisim.js';
import { simulate } from '../core/compile.js';

const nextpnr = nextpnrGowinNode();
export const N9 = { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' };

/** The module t of `text` placed and routed, its ports on `pins` { port: pin }: { r, log, files, own, given, again(netlist, onLine) },
 *  `again` nextpnr run once more on another netlist. */
export async function route(text, pins, dev = N9) {
  const files = {}, log = [];
  let args, own;
  const io = { ...nextpnr, run: (a, f, onLine) => { args = [a, f]; return nextpnr.run(a, f, onLine); } };
  const r = await runFlow({ top: 't', family: 'gowin', ...dev, steps: ['synth', 'translate', 'par'] }, {
    log: l => log.push(l), sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf: Object.entries(pins).map(([p, n]) => `IO_LOC "${p}" ${n};\n`).join(''), ucfName: 't.cst',
    yosys: yosysNode, nextpnr: { gowin: io }, write: (n, x) => { files[n] = x; if (n === 'open/t.json') own = x; return `build/${n}`; }, read: n => files[n] ?? null, save: () => {} });
  return { r, log, files, own, given: args?.[1]['netlist.json'], again: (netlist, onLine = () => {}) => nextpnr.run(args[0], { ...args[1], 'netlist.json': netlist }, onLine) };
}

export const cells = json => Object.values(JSON.parse(typeof json === 'string' ? json : new TextDecoder().decode(json)).modules).flatMap(m => Object.values(m.cells || {}));
export const count = (json, re) => cells(json).filter(c => re.test(c.type)).length;

/** The source and the routed design on the same clock and inputs, 600 clocks, their outputs compared before each edge: the lines
 *  logged, 'bad 0' and `<watched> alive` when they agree and the output `watched` did change. `inputs`: { port: the Verilog that gives it, of
 *  the random word x }. */
export async function same(text, routedJson, inputs, outputs, watched) {
  const j = JSON.parse(typeof routedJson === 'string' ? routedJson : new TextDecoder().decode(routedJson));
  if (j.modules.t) { j.modules.top = j.modules.t; delete j.modules.t; }   // (Yosys's netlist, its module as nextpnr names it)
  const net = { path: 'r.v', lang: 'verilog', text: await routedVerilog(gowinRoutedCells(JSON.stringify(j)), yosysNode, 'r') };
  const src = { path: 't.v', lang: 'verilog', text }, ins = Object.keys(inputs), n = ins.length, w = outputs.indexOf(watched);
  const inst = (mod, u, o) => `${mod} ${u} (.clk(clk), ${ins.map((p, k) => `.${p}(i[${k}])`).join(', ')}, ${outputs.map((p, k) => `.${p}(${o}[${k}])`).join(', ')});`;
  const tb = { path: 'tb.v', lang: 'verilog', text: `module tb;
  reg clk = 0; reg [${n - 1}:0] i = 0; integer n, bad = 0, ones = 0, changes = 0; reg last = 0; reg [31:0] x = 32'h1234ABCD;
  wire [${outputs.length - 1}:0] a, b;
  ${inst('t', 'u0', 'a')}
  ${inst('r', 'u1', 'b')}
  initial begin
    for (n = 0; n < 600; n = n + 1) begin
      #10 x = {x[30:0], x[31] ^ x[21] ^ x[1] ^ x[0]};
      i = {${ins.map(p => inputs[p]).reverse().join(', ')}};
      #10 if (a !== b) bad = bad + 1;
      if (a[${w}]) ones = ones + 1;
      if (a[${w}] !== last) changes = changes + 1;
      last = a[${w}];
      #10 clk = 1; #10 clk = 0;
    end
    $display("bad %0d", bad);
    if (ones > 30 && changes > 30) $display("${watched} alive");
  end
endmodule
` };
  const s = simulate([...primitiveSources([net, src]), net, src, tb], 'tb', { until: 1e9 });
  assert.deepEqual([...s.lib.errors, ...s.design.diags].map(d => d.message), []);
  return s.sim.log.map(e => e.text);
}
