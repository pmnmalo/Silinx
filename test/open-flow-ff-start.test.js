// The Spartan-3E's flip-flops with no INIT written, through the whole open flow (#11726): a set or preset one starts at its
// library's 1 and the others at 0, in the slices and in the I/O blocks, instances and registers inferred from the HDL; the
// post-synthesis simulation model the same. A build had each at 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, tmp, openFlow } from './open-flow-lib.mjs';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { startValue } from '../packages/silinx-fpga/src/index.js';
import { nextpnrNetlist } from '../packages/silinx-fpga/src/open-flow-nextpnr.js';
import { readYosysJson } from '../packages/silinx-fpga/src/index.js';
import { pack } from '../packages/silinx-fpga/src/fpga/pack.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources } from '../core/unisim.js';
import { Simulator } from '../core/simulator.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { postSynthesisModels, postTranslateModels, postMapModels } from '../core/sim-model.js';

// output -> [its flip-flop, the INIT written, its other pins, the start ISE gives, its place when an I/O block's, its data input]
const FFS = {
  'led[0]': ['FDP', '', '.PRE(p)', 1], 'led[1]': ['FDP', "1'b0", '.PRE(p)', 0], 'led[2]': ['FDP', "1'b1", '.PRE(p)', 1], 'led[3]': ['FDS', '', '.S(p)', 1],
  'led[4]': ['FDC', '', '.CLR(p)', 0], 'led[5]': ['FDR', '', '.R(p)', 0], 'led[6]': ['FD', '', '', 0], 'led[7]': ['FDP', '', ".PRE(1'b0)", 1],
  'seg[1]': ['FDP', "1'b0", '.PRE(p)', 0, 'OFF1'], 'seg[2]': ['FDS', "1'b0", '.S(p)', 0], 'seg[3]': ['LDP', '', '.PRE(p)', 1], 'seg[4]': ['FDP', '', '.PRE(p)', 1, 'OFF1'],
  'seg[5]': ['FDSE', '', '.CE(sw[1]), .S(p)', 1], 'seg[6]': ['FDP_1', '', '.PRE(p)', 1], dp: ['FD', "1'b1", '', 1],
  'an[0]': ['FDP', '', '.PRE(p)', 1, 'IFF1', 'b[0]'], 'an[1]': ['FDP', "1'b0", '.PRE(p)', 0, 'IFF1', 'b[1]'], 'an[2]': ['FDC', '', '.CLR(p)', 0, 'IFF1', 'b[2]'],
  'an[3]': ['FDPE', '', '.CE(sw[1]), .PRE(p)', 1],
};
const INFERRED = { q0: 1, q1: 1, q2: 0 };
const instances = Object.entries(FFS).map(([q, [type, init, sr, , , d]], i) => `  ${type}${init && ` #(.INIT(${init}))`} u${i} (.Q(${q}), .${type === 'LDP' ? 'G' : 'C'}(clk), .D(${d ?? `sw[${i % 8}]`})${sr && `, ${sr}`});`).join('\n');
const DESIGN = `module top (input clk, input p, input [7:0] sw, input [2:0] b, output [7:0] led, output [6:0] seg, output dp, output [3:0] an);
${instances}
  reg q0, q1, q2;
  always @(posedge clk or posedge p) if (p) q0 <= 1; else q0 <= sw[0] ^ sw[1];
  always @(posedge clk) if (p) q1 <= 1; else q1 <= sw[2] ^ sw[3];
  always @(posedge clk or posedge p) if (p) q2 <= 0; else q2 <= sw[4] ^ sw[5];
  assign seg[0] = q2 ^ q1 ^ q0;
endmodule
`;

test('#11726 the Spartan-3E: a set or preset flip-flop with no INIT is built with INIT1, a clear, reset or plain one with INIT0; no warning', { timeout: 300000 }, () => {
  const dir = path.join(tmp, 'ff-start'), out = path.join(tmp, 'ff-start-out'), from = path.join(ROOT, 'test/fixtures/open-flow');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(from, 'feat_iob_ddr_v/silinx.json'), path.join(dir, 'silinx.json'));
  fs.writeFileSync(path.join(dir, 'top.v'), DESIGN);
  const pins = fs.readFileSync(path.join(from, 'basys2.ucf'), 'utf8').split('\n').filter(l => /"(clk|sw<|led<|seg<|dp|an<)/.test(l));
  fs.writeFileSync(path.join(dir, 'top.ucf'), `${pins.join('\n')}\n${[['p', 'G12'], ['b<0>', 'C11'], ['b<1>', 'M4'], ['b<2>', 'A7']].map(([n, l]) => `NET "${n}" LOC = "${l}" | IOSTANDARD = LVCMOS33 ;\n`).join('')}${['seg<1>', 'seg<4>', 'b<0>', 'b<1>', 'b<2>'].map(n => `NET "${n}" IOB = TRUE ;\n`).join('')}`);
  const r = openFlow(dir, out);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.deepEqual(r.warnings, []);
  assert.match(r.stdout, /top\.bit: complete \(every feature in the bit database\)/);
  // each flip-flop's start in the routed design, by its name
  const starts = new Map(), blocks = new Map();
  for (const inst of parseXdl(fs.readFileSync(path.join(out, 'routed.xdl'), 'utf8')).insts) {
    const of = new Map(inst.cfg.map(c => [c.attr, c]));
    for (const c of inst.cfg) if (/^(FF[XY]|[IO]FF1)$/.test(c.attr) && /^#(FF|LATCH)$/.test(c.value)) { starts.set(c.name, of.get(`${c.attr}_INIT_ATTR`).value); blocks.set(c.name, c.attr); }
  }
  Object.entries(FFS).forEach(([q, [type, , , start, place]], i) => {
    assert.equal(starts.get(`u${i}`), `INIT${start}`, `${q}, ${type}`);
    if (place) assert.equal(blocks.get(`u${i}`), place, `${q}, ${type}, in its I/O block`); else assert.match(blocks.get(`u${i}`), /^FF[XY]$/, `${q}, ${type}, in a slice`);
  });
  const inferred = [...starts].filter(([n]) => !/^u\d+$/.test(n)).map(([, v]) => v).sort();
  assert.deepEqual(inferred, Object.values(INFERRED).map(v => `INIT${v}`).sort(), 'q0, q1, q2');
});

test('#11726 startValue: the INIT written; none, or the synthesis\'s x: 1 with a set or preset, else 0', () => {
  for (const [init, high, start] of [['1', false, 1], ['0', true, 0], [1, false, 1], [0, true, 0], ['x', true, 1], ['x', false, 0], [undefined, true, 1], [undefined, false, 0], ['00000000000000000000000000000001', false, 1]]) {
    assert.equal(startValue(init === undefined ? {} : { INIT: init }, high), start, `${init} ${high}`);
  }
  assert.equal(startValue(undefined, true), 1);
});

test('#11726 the netlist given to nextpnr: the 1 written on a set or preset cell alone, its other parameters kept', () => {
  const cell = (type, parameters) => ({ type, parameters, attributes: {}, port_directions: {}, connections: {} });
  const cells = { a: cell('FDPE', {}), b: cell('FDSE', { INIT: 'x', IS_C_INVERTED: '1' }), c: cell('FDPE', { INIT: '0' }), d: cell('FDCE', { INIT: 'x' }), e: cell('FDRE', {}), f: cell('LDPE', {}) };
  const { json } = nextpnrNetlist(JSON.stringify({ modules: { t: { attributes: { top: 1 }, ports: {}, cells, netnames: {} } } }), 't', '');
  const init = Object.fromEntries(Object.entries(json.modules.t.cells).map(([n, c]) => [n, c.parameters.INIT]));
  assert.deepEqual(init, { a: '1', b: '1', c: '0', d: 'x', e: undefined, f: '1' });
  assert.equal(json.modules.t.cells.b.parameters.IS_C_INVERTED, '1');
});

// the models written of the netlist, before any clock edge and with the preset, the set and the clear at 0
const MODEL = `module m (input clk, input p, input [5:0] d, output [5:0] o);
  reg a, b, c;
  always @(posedge clk or posedge p) if (p) a <= 1; else a <= d[0];
  always @(posedge clk) if (p) b <= 1; else b <= d[1];
  always @(posedge clk or posedge p) if (p) c <= 0; else c <= d[2];
  FDP u3 (.Q(o[3]), .C(clk), .D(d[3]), .PRE(p));
  FDS #(.INIT(1'b0)) u4 (.Q(o[4]), .C(clk), .D(d[4]), .S(p));
  FDC u5 (.Q(o[5]), .C(clk), .D(d[5]), .CLR(p));
  assign o[2:0] = {c, b, a};
endmodule
`;
const BENCH = `module tb; reg clk = 0, p = 0; reg [5:0] d = 0; wire [5:0] o;
  m dut (.clk(clk), .p(p), .d(d), .o(o));
  initial begin #150 $display("start %b", o); end
endmodule
`;

test('#11726 the post-synthesis, post-translate and post-map models, in VHDL and in Verilog, start each flip-flop as the circuit does', async () => {
  const src = [{ path: 'm.v', lang: 'verilog', text: MODEL }];
  const r = await synthesizeOpen(elaborate(compile([...primitiveSources(src), ...src]), 'm'), { family: 'spartan3e', run: yosysNode });
  const nl = readYosysJson(r.files['m.json']);
  const models = { synthesis: postSynthesisModels(r, { top: 'm' }), translate: postTranslateModels(nl, { top: 'm' }), map: postMapModels(nl, pack(nl), { top: 'm' }) };
  for (const [name, model] of Object.entries(models)) {
    for (const lang of ['vhdl', 'verilog']) {
      const all = [{ path: `m.${lang}`, lang, text: model[lang] }, { path: 'tb.v', lang: 'verilog', text: BENCH }];
      const sim = new Simulator(elaborate(compile([...primitiveSources(all), ...all]), 'tb'));
      sim.run(2e5);
      assert.deepEqual(sim.log.map(e => e.text), ['start 001011'], `${name}, ${lang}`);
    }
  }
});
