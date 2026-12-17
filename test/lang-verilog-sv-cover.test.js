// Verilog conformance: SystemVerilog's covergroups in test benches (#8829, #8664 phase 5; IEEE 1800-2017 19): a
// covergroup sampled at its event or by sample(…) with arguments, its coverpoints' bins (values and ranges, arrays of
// bins, automatic bins, default, ignore and illegal ones, iff), its options, get_coverage(), get_inst_coverage(),
// $get_coverage(), start() / stop(), crosses (part 2: automatic bins, binsof selects, ignore and illegal ones, a
// variable's implicit coverpoint), and the Coverage report's covergroups (core/coverage.js). The reference: the bins
// hit counted by hand from the stimulus, the coverages from IEEE 1800-2017 19.11's formulas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { compile, elaborate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { coverageReport, coverageData, startCoverage } from '../core/coverage.js';
import { hdlCheck } from '../core/hdl-check.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (covergroups are loaded with the classes, as the app's compiles await them)

// a test bench's printed lines and its log's other entries; Check Syntax's diagnostics (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text }, 'tb', { allowErrors: true });
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return { out: r.sim.log.filter(e => e.kind === 'print').map(e => e.text), other: r.sim.log.filter(e => e.kind !== 'print').map(e => `${e.kind}: ${e.text}`) };
}
// the Coverage report of a test bench's run
function report(text) {
  const sources = [{ path: 't.sv', text }];
  const lib = compile(sources), design = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...design.diags].filter(d => d.severity === 'error'), []);
  const s = new Simulator(design, {});
  startCoverage(s);
  s.run(1e6);
  return coverageReport(s, sources);
}

const TB = `module tb;
  logic clk = 0;
  logic [2:0] op;
  logic [7:0] data;
  logic en;
  always #5 clk = ~clk;
  covergroup cg @(posedge clk);
    c_op: coverpoint op;
    c_data: coverpoint data iff (en) {
      bins zero = {0};
      bins low[2] = {[1:8]};
      bins high = {[200:$]};
      ignore_bins skip = {100};
      illegal_bins bad = {99};
      bins rest = default;
    }
  endgroup
  cg c1 = new;
  initial begin
    en = 1;
    for (int i = 0; i < 6; i++) begin op = i; data = i * 2; @(negedge clk); end
    en = 0; data = 255; @(negedge clk);
    en = 1; data = 99; @(negedge clk);
    data = 150; @(negedge clk);
    data = 100; @(negedge clk);
    $display("%0.2f %0.2f", c1.get_inst_coverage(), c1.get_coverage());
    $finish;
  end
endmodule
`;

test('a covergroup sampled at its event: value, range, array, automatic and default bins, iff, ignore and illegal bins', () => {
  const { out, other } = run(TB);
  // (c_op: 6 of its 8 automatic bins; c_data: zero, low[0] (2, 4), low[1] (6, 8) of 4, high missed (255 sampled with en
  // low), 99 illegal, 10 and 150 the default bin, 100 ignored: 3/4; the covergroup (75 + 75) / 2)
  assert.deepEqual(out, ['75.00 75.00']);
  assert.deepEqual(other, ['error: illegal bin bad of coverpoint c_data in covergroup cg hit at 75 ns: value 99', 'note: simulation finished ($finish) at 100 ns']);
  const r = report(TB), g = r.groups[0];
  assert.deepEqual(g.points.map(p => `${p.name} ${p.hit}/${p.total} ${p.bins.map(b => `${b.name}=${b.count}`).join(' ')}`), [
    'c_op 6/8 auto[0]=1 auto[1]=1 auto[2]=1 auto[3]=1 auto[4]=1 auto[5]=5 auto[6]=0 auto[7]=0',
    'c_data 3/4 zero=1 low[0]=2 low[1]=2 high=0 rest=2']);
  assert.equal(g.coverage, 75);
  assert.deepEqual(r.totals.bins, { hit: 9, total: 12 });
  assert.match(r.summary, /, covergroup bins 9\/12 \(75%\)$/);
  assert.deepEqual(r.warnings.filter(w => w.startsWith('covergroup')), ['covergroup cg in tb: bins c_op.auto[6], c_op.auto[7], c_data.high never hit']);
  assert.deepEqual(coverageData(r).covergroups, [{ name: 'cg', scope: 'tb', coverage: 75, points: [
    { name: 'c_op', coverage: 75, hit: 6, total: 8, uncovered: ['auto[6]', 'auto[7]'] }, { name: 'c_data', coverage: 75, hit: 3, total: 4, uncovered: ['high'] }] }]);
  assert.deepEqual(coverageData(r, 'full').covergroups[0].instances, [75]);
});

test('sample(…) with arguments, two instances: get_inst_coverage one\'s, get_coverage both merged, $get_coverage every type\'s; options; start / stop', () => {
  const { out, other } = run(`module tb;
  covergroup cs with function sample(bit [1:0] k, bit [3:0] n);
    option.at_least = 2;
    ck: coverpoint k;
    cn: coverpoint n { option.weight = 0; bins lo = {[0:7]}; bins hi = {[8:15]}; }
  endgroup
  covergroup few with function sample(int v);
    option.auto_bin_max = 4;
    coverpoint v[3:0];
  endgroup
  cs a = new, b = new;
  few f = new;
  initial begin
    a.sample(0, 1); a.sample(0, 1); a.sample(1, 9);
    b.sample(1, 2); b.sample(2, 3); b.sample(2, 3);
    b.stop(); b.sample(3, 3); b.sample(3, 3); b.start();
    f.sample(17); f.sample(3);
    $display("%0.2f %0.2f %0.2f %0.2f", a.get_inst_coverage(), b.get_inst_coverage(), a.get_coverage(), f.get_coverage());
    $display("%0.2f", $get_coverage());
  end
endmodule
`);
  // (at_least 2: a's k=0 twice (1 of 4 bins), b's k=2 twice (1/4); merged k=0, 1, 2 twice (3/4); cn's weight 0: not
  // counted; few: 4 automatic bins of 4 values each ([0:3] … [12:15]), 17's low bits 1 and 3 in [0:3]: 1/4)
  assert.deepEqual(out, ['25.00 25.00 75.00 25.00', '50.00']);
  assert.deepEqual(other, []);
});

test('sampling skips a value with x or z bits; a coverpoint of a signed expression; bins arrays of each value', () => {
  const { out } = run(`module tb;
  covergroup s with function sample(logic signed [2:0] v);
    cv: coverpoint v { bins neg[] = {[-4:-1]}; bins nonneg = {[0:3]}; }
  endgroup
  s c = new;
  initial begin
    c.sample(-4); c.sample(-1); c.sample(3'bx01); c.sample(2);
    $display("%0.2f", c.get_inst_coverage());
  end
endmodule
`);
  assert.deepEqual(out, ['60.00']);
});

test('the errors, each at its line', () => {
  const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  const cg = body => `module tb;\n  logic [3:0] a; real r;\n  covergroup g;\n    ${body}\n  endgroup\n  g h = new;\nendmodule\n`;
  assert.deepEqual(errs(cg('coverpoint a { bins t = (1 => 2); }')), ['error 4: transition bins (a => b) are not supported yet: cover the values']);
  assert.deepEqual(errs(cg('coverpoint a { wildcard bins w = {4\'b1?0?}; }')), ['error 4: wildcard bins are not supported yet: list the values']);
  assert.deepEqual(errs(cg('coverpoint r;')), ['error 4: a coverpoint covers an integral value (bit, logic, int…)']);
  assert.deepEqual(errs(cg('coverpoint a { bins x = {1}; bins x = {2}; }')), ["error 4: bins 'x' is declared twice in coverpoint 'a'"]);
  assert.deepEqual(errs(cg('coverpoint a; coverpoint a;')), ["error 4: coverpoint 'a' is declared twice in covergroup 'g'"]);
  assert.deepEqual(errs(cg('option.goal_x = 3; coverpoint a;')), ['error 4: option.goal_x is not supported (option.at_least, auto_bin_max, weight, goal, per_instance, comment)']);
  assert.deepEqual(errs(cg('coverpoint a { bins d[2] = default; }')), ['error 4: bins d = default: one bin, not an array']);
  assert.deepEqual(errs(cg('coverpoint zz;')), ["error 4: 'zz' is not declared"]);
  assert.deepEqual(errs('module tb;\n  covergroup g(int n);\n  endgroup\nendmodule\n'), ["error 2: a covergroup's arguments are not supported yet: read the values it needs from the scope it is in"]);
  assert.deepEqual(errs('class C;\n  covergroup g;\n  endgroup\nendclass\nmodule tb; endmodule\n'), ['error 2: a covergroup in a class is not supported yet: declare it in the module or program']);
  assert.deepEqual(errs('covergroup g @(posedge clk);\nendgroup\nmodule tb; endmodule\n'), ['error 1: a covergroup outside a module has no sampling event: call its sample()']);
  const use = body => `module tb;\n  covergroup g with function sample(bit b);\n    coverpoint b;\n  endgroup\n  g h = new; real x;\n  initial begin\n    ${body}\n  end\nendmodule\n`;
  assert.deepEqual(errs(use('h.get_coverage();')), ['error 7: get_coverage() returns the coverage, a real: use its value']);
  assert.deepEqual(errs(use('x = h.stop();')), ['error 7: stop() is a statement: it returns nothing']);
  assert.deepEqual(errs(use('h.sample();')), ["error 7: missing argument 'b' in call to 'sample'"]);
});

test('a null handle\'s sample(): an error when it runs; synthesis refuses a covergroup; Check Syntax warns of a .v file', () => {
  assert.deepEqual(sim({ 't.sv': 'module tb;\n  covergroup g with function sample(bit b);\n    coverpoint b;\n  endgroup\n  g h;\n  initial h.sample(1);\nendmodule\n' }, 'tb', { allowErrors: true }).out,
    ['null handle: its sample() called (in tb/initial_6)']);
  const text = 'module q(input clk, input [1:0] a, output reg y);\n  covergroup g @(posedge clk);\n    coverpoint a;\n  endgroup\n  g h = new;\n  always @(posedge clk) y <= a[0];\nendmodule\n';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /cannot be synthesized: it belongs to a test bench/);
  // (its handle's new: a class's construct too)
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text }] }).diags.filter(d => d.message.startsWith('SystemVerilog')).map(d => `${d.line}: ${d.message}`),
    ["2: SystemVerilog construct 'covergroup' in a Verilog file: rename it .sv", "5: SystemVerilog construct 'class' in a Verilog file: rename it .sv"]);
});

// crosses (#8829 part 2, IEEE 1800-2017 19.6)
const XTB = `module tb;
  logic c;
  covergroup g with function sample(logic [1:0] x, logic [1:0] y, logic z);
    ca: coverpoint x { bins lo = {[0:1]}; bins hi = {[2:3]}; }
    cb: coverpoint y { bins zero = {0}; bins one = {1}; bins big = {[2:3]}; }
    axb: cross ca, cb {
      bins both_hi = binsof(ca.hi) && binsof(cb.big);
      ignore_bins nz = binsof(cb) intersect {1} && binsof(ca.lo);
      illegal_bins bad = binsof(ca.hi) && binsof(cb.zero);
    }
    cz: cross ca, z;
  endgroup
  g h = new;
  initial begin
    h.sample(0, 0, 0); h.sample(1, 1, 1); h.sample(2, 3, 0); h.sample(3, 2, 1); h.sample(2, 0, 0); h.sample(0, 2, 1);
    $display("%0.2f %0.2f", h.get_inst_coverage(), $get_coverage());
  end
endmodule
`;
test('a cross: a tuple of its coverpoints\' bins per bin, a user bins of a select, ignore and illegal selects, a variable\'s implicit coverpoint', () => {
  const { out, other } = run(XTB);
  // (axb: (hi,big) both_hi's, (lo,one) ignored, (hi,zero) illegal, the three others automatic: 3 of 4 hit; cz: every
  // tuple of ca's two bins and z's two automatic ones hit; ca, cb and z all hit: (100 + 100 + 75 + 100 + 100) / 5)
  assert.deepEqual(out, ['95.00 95.00']);
  assert.deepEqual(other, ['error: illegal bin bad of cross axb in covergroup g hit at 0 ns: bins <hi,zero>']);
  const r = report(XTB.replace('logic c;', 'logic c;\n  initial #1 $finish;'));
  assert.deepEqual(r.groups[0].points.map(p => `${p.name} ${p.hit}/${p.total} ${p.bins.map(b => `${b.name}=${b.count}`).join(' ')}`), [
    'ca 2/2 lo=3 hi=3', 'cb 3/3 zero=2 one=1 big=3',
    'axb 3/4 both_hi=2 <lo,zero>=1 <lo,big>=1 <hi,one>=0',
    'z 2/2 auto[0]=3 auto[1]=3',
    'cz 4/4 <lo,auto[0]>=1 <lo,auto[1]>=2 <hi,auto[0]>=2 <hi,auto[1]>=1']);
  assert.deepEqual(r.warnings.filter(w => w.startsWith('covergroup')), ['covergroup g in tb: bin axb.<hi,one> never hit']);
  assert.deepEqual(coverageData(r).covergroups[0].points.filter(p => p.cross).map(p => [p.name, p.cross, p.uncovered]), [['axb', ['ca', 'cb'], ['<hi,one>']], ['cz', ['ca', 'z'], []]]);
});

test('a cross sampled at an event, with iff, its coverpoints\' iff and ignored values; a cross\'s option.weight', () => {
  const { out } = run(`module tb;
  logic clk = 0, en = 1;
  logic [1:0] a, b;
  always #5 clk = ~clk;
  covergroup g @(posedge clk);
    ca: coverpoint a { ignore_bins three = {3}; }
    cb: coverpoint b iff (b != 0);
    x: cross ca, cb iff (en) { option.weight = 2; }
  endgroup
  g h = new;
  initial begin
    a = 0; b = 1; @(negedge clk);
    a = 3; b = 1; @(negedge clk);
    a = 1; b = 0; @(negedge clk);
    en = 0; a = 2; b = 2; @(negedge clk);
    $display("%0.2f", h.get_coverage());
    $finish;
  end
endmodule
`);
  // (ca: 0, 1 and 2 of its three bins (3 ignored): 100; cb: 1 and 2 of its four (0 not sampled): 50; x: (0,1) only (a = 3
  // ignored, b = 0 not sampled, en low): 1 of 3 × 4 bins; (100 + 50 + 2 × 100 / 12) / 4)
  assert.deepEqual(out, [(((100 + 50 + 2 * 100 / 12) / 4).toFixed(2))]);
});

test('a cross\'s errors, each at its line', () => {
  const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  const cg = body => `module tb;\n  logic [3:0] a, b; real r;\n  covergroup g;\n    ca: coverpoint a; cb: coverpoint b;\n    ${body}\n  endgroup\n  g h = new;\nendmodule\n`;
  assert.deepEqual(errs(cg('cross ca;')), ['error 5: a cross crosses two coverpoints or more']);
  assert.deepEqual(errs(cg('x: cross ca, cb { bins q = binsof(a); }')), ["error 5: binsof(a): 'a' is not a coverpoint of cross 'x'"]);
  assert.deepEqual(errs(cg('x: cross ca, cb { bins q = binsof(ca.lo); }')), ["error 5: binsof(ca.lo): coverpoint 'ca' has no bins 'lo'"]);
  assert.deepEqual(errs(cg('x: cross ca, cb { bins q = binsof(ca); bins q = binsof(cb); }')), ["error 5: bins 'q' is declared twice in cross 'x'"]);
  assert.deepEqual(errs(cg('x: cross ca, cb { bins q[] = binsof(ca); }')), ['error 5: an array of cross bins is not supported: one bin per select']);
  assert.deepEqual(errs(cg('x: cross ca, cb { bins q = binsof(ca) with (ca > 1); }')), ["error 5: a cross bins' with is not supported: select its bins with binsof … intersect"]);
  assert.deepEqual(errs(cg('x: cross ca, cb { bins q = ca; }')), ["error 5: expected binsof(…) in a cross's bins but found 'ca'"]);
  assert.deepEqual(errs(cg('ca: cross ca, cb;')), ["error 5: cross 'ca' is declared twice in covergroup 'g'"]);
  assert.deepEqual(errs(cg('x: cross ca, cb; y: cross x, ca;')), ["error 5: cross 'y': 'x' is a cross, not a coverpoint"]);
  // (a coverpoint declared after the cross that names it)
  assert.deepEqual(errs(cg('x: cross ca, cc; cc: coverpoint a[0];')), []);
  assert.deepEqual(errs(cg('cross ca, r;')), ['error 5: a coverpoint covers an integral value (bit, logic, int…)']);
  assert.deepEqual(errs(cg('cross ca, zz;')), ["error 5: 'zz' is not declared"]);
  assert.deepEqual(errs(`module tb;\n  logic [15:0] a, b;\n  covergroup g;\n    option.auto_bin_max = 1000;\n    cross a, b;\n  endgroup\n  g h = new;\nendmodule\n`), ['error 5: cross cross_0: 1000000 bins, more than 65536']);
});
