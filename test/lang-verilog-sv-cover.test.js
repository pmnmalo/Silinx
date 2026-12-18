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

test('sample(…) with arguments, two instances: get_inst_coverage one\'s, get_coverage both merged (merge_instances), $get_coverage every type\'s; options; start / stop', () => {
  const { out, other } = run(`module tb;
  covergroup cs with function sample(bit [1:0] k, bit [3:0] n);
    option.at_least = 2;
    type_option.merge_instances = 1;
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
  // (at_least 2: a's k=0 twice (1 of 4 bins), b's k=2 twice (1/4), cn's option.weight 0: not counted; merged (the
  // type's, by type_option.weight: cn counted): k=0, 1, 2 twice (3/4), cn's lo five times, hi once (1/2), 62.5; few: 4 automatic
  // bins of 4 values each ([0:3] … [12:15]), 17's low bits 1 and 3 in [0:3]: 1/4; $get_coverage: (62.5 + 25) / 2)
  assert.deepEqual(out, ['25.00 25.00 62.50 25.00', '43.75']);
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
  assert.deepEqual(errs(cg('coverpoint r;')), ['error 4: a coverpoint covers an integral value (bit, logic, int…)']);
  assert.deepEqual(errs(cg('coverpoint a { bins x = {1}; bins x = {2}; }')), ["error 4: bins 'x' is declared twice in coverpoint 'a'"]);
  assert.deepEqual(errs(cg('coverpoint a; coverpoint a;')), ["error 4: coverpoint 'a' is declared twice in covergroup 'g'"]);
  assert.deepEqual(errs(cg('option.goal_x = 3; coverpoint a;')), ['error 4: option.goal_x is not supported (option.at_least, auto_bin_max, weight, goal, name, comment, per_instance, detect_overlap, cross_num_print_missing, get_inst_coverage; type_option.weight, goal, comment, merge_instances, strobe)']);
  // (#8861: a name of Object.prototype is no option either)
  assert.deepEqual(errs(cg('option.toString = 3; coverpoint a;')), ['error 4: option.toString is not supported (option.at_least, auto_bin_max, weight, goal, name, comment, per_instance, detect_overlap, cross_num_print_missing, get_inst_coverage; type_option.weight, goal, comment, merge_instances, strobe)']);
  assert.deepEqual(errs(cg('type_option.constructor = 3; coverpoint a;')), ['error 4: type_option.constructor is not supported (option.at_least, auto_bin_max, weight, goal, name, comment, per_instance, detect_overlap, cross_num_print_missing, get_inst_coverage; type_option.weight, goal, comment, merge_instances, strobe)']);
  assert.deepEqual(errs(cg('coverpoint a { bins d[2] = default; }')), ['error 4: bins d = default: one bin, not an array']);
  assert.deepEqual(errs(cg('coverpoint zz;')), ["error 4: 'zz' is not declared"]);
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

// part 3: transitions, wildcards, the options (IEEE 1800-2017 19.5.2, 19.5.4, 19.7, 19.11)
test('transition bins: sequences, repetitions, an array of transitions, an illegal one; wildcard bins; the default bin', () => {
  const { out, other } = run(`module tb;
  covergroup g with function sample(logic [3:0] v);
    cv: coverpoint v {
      bins t = (1 => 2 => 3), (4 => 5);
      bins r = (6 [*3]);
      bins ta[] = (1, 2 => 7, 8);
      bins rr = (10 => 11 [*2:3]);
      wildcard bins w = {4'b1?0?};
      illegal_bins bad = (9 => 9);
      bins rest = default;
    }
  endgroup
  g h = new;
  initial begin
    h.sample(1); h.sample(2); h.sample(3); h.sample(4); h.sample(5); h.sample(6); h.sample(6); h.sample(6); h.sample(6);
    h.sample(2); h.sample(8); h.sample(12); h.sample(9); h.sample(9); h.sample(0);
    h.sample(10); h.sample(11); h.sample(11); h.sample(11); h.sample(11);
    $display("%0.2f", h.get_inst_coverage());
  end
endmodule
`);
  // (t: 1 2 3 and 4 5; r: the third and the fourth 6; ta: 2 => 8 alone; rr: 10 11 11 and 10 11 11 11, not the fifth
  // 11; w (1?0?): 8, 12, 9 (the second 9 illegal, not counted); the default bin: every value no value bin has (the
  // transition bins are not value bins); 5 bins of 8 hit)
  assert.deepEqual(out, ['62.50']);
  assert.deepEqual(other, ['error: illegal bin bad of coverpoint cv in covergroup g hit at 0 ns: values 9 => 9']);
});

test('get_coverage(): the instances\' mean by default, type_option.weight in $get_coverage, an ignore transition, detect_overlap\'s warning', () => {
  const text = `module tb;
  covergroup a with function sample(bit [1:0] v);
    type_option.weight = 3;
    coverpoint v { option.detect_overlap = 1; bins lo = {[0:1]}; bins mid = {[1:2]}; bins hi = {3}; }
  endgroup
  covergroup b with function sample(bit [1:0] v);
    coverpoint v { bins up = (0 => 1), (1 => 2); ignore_bins skip = (2 => 3 => 0); bins any = (3 => 0); }
  endgroup
  a x = new, y = new;
  b z = new;
  initial begin
    x.sample(0); y.sample(3); y.sample(2);
    z.sample(0); z.sample(1); z.sample(2); z.sample(3); z.sample(0);
    $display("%0.2f %0.2f %0.2f %0.2f", x.get_inst_coverage(), y.get_inst_coverage(), x.get_coverage(), z.get_coverage());
    $display("%0.2f", $get_coverage());
  end
endmodule
`;
  // (x: lo (1/3); y: hi and mid (2/3); a's type: their mean, 50, not merged (3/3); b: up hit, any's (3 => 0) ignored as
  // (2 => 3 => 0) ends there: 50; $get_coverage: (3 × 50 + 50) / 4)
  assert.deepEqual(sim({ 't.sv': text }, 'tb').out, ['33.33 66.67 50.00 50.00', '50.00']);
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), ["warning 4: coverpoint 'v': bins lo and mid overlap (option.detect_overlap)"]);
  const g = report(text.replace('initial begin', 'initial begin #1;')).groups;
  assert.deepEqual(g.map(x => [x.name, Math.round(x.coverage * 100) / 100, x.instances.map(i => Math.round(i.coverage * 100) / 100)]), [['a', 50, [33.33, 66.67]], ['b', 50, [50]]]);
});

test('part 3\'s errors, each at its line', () => {
  const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  const cg = body => `module tb;\n  logic [3:0] a;\n  covergroup g;\n    ${body}\n  endgroup\n  g h = new;\nendmodule\n`;
  assert.deepEqual(errs(cg('coverpoint a { bins t = (1 [-> 2] => 3); }')), ["error 4: a transition's [-> …] repetition is not supported: write [* n] (consecutive)"]);
  assert.deepEqual(errs(cg('coverpoint a { bins t = (1 [= 2]); }')), ["error 4: a transition's [= …] repetition is not supported: write [* n] (consecutive)"]);
  assert.deepEqual(errs(cg('coverpoint a { bins t = (1 [*0]); }')), ['error 4: bins t: a repetition [* 0] is of 1 or more']);
  assert.deepEqual(errs(cg('coverpoint a { bins t[2] = (1 => 2); }')), ['error 4: bins t[N] of transitions: write t[] (one bin per transition) or one bin']);
  assert.deepEqual(errs(cg('coverpoint a { wildcard bins t = (1 => 2); }')), ['error 4: wildcard bins t: of values, not transitions']);
  assert.deepEqual(errs(cg("coverpoint a { wildcard bins w[] = {4'b1?0?}; }")), ['error 4: wildcard bins w: one bin, not an array']);
  assert.deepEqual(errs(cg('type_option.strobe = 1; coverpoint a;')), ['error 4: type_option.strobe = 1 (sampling at the end of the time step) is not supported']);
  assert.deepEqual(errs(cg('coverpoint a { type_option.merge_instances = 1; }')), ['error 4: type_option.merge_instances is not supported (option.at_least, auto_bin_max, weight, goal, name, comment, per_instance, detect_overlap, cross_num_print_missing, get_inst_coverage; type_option.weight, goal, comment, merge_instances, strobe)']);
  assert.deepEqual(errs(cg('option.name = 3; coverpoint a;')), ['error 4: option.name is a string']);
  assert.deepEqual(errs(cg('option.name = "g1"; option.comment = "the values"; option.cross_num_print_missing = 5; option.get_inst_coverage = 1; coverpoint a;')), []);
});

test('transitions of an enum\'s states sampled at an event: a name\'s repetition (RUN [*4:8]), an illegal one; a wildcard bins of a byte', () => {
  const { out, other } = run(`module tb;
  typedef enum logic [1:0] { IDLE, RUN, DONE } st_t;
  st_t state = IDLE; logic [7:0] opcode = 0; logic clk = 0;
  always #5 clk = ~clk;
  covergroup fsm_cg @(posedge clk);
    coverpoint state {
      bins start = (IDLE => RUN);
      bins long_run = (RUN [*4:8]);
      bins steps[] = (IDLE, RUN => DONE);
      illegal_bins skip = (IDLE => DONE);
    }
    coverpoint opcode { wildcard bins loads = {8'b0001_????}; }
  endgroup
  fsm_cg c = new;
  initial begin
    @(negedge clk) state = RUN; opcode = 8'h13;
    repeat (4) @(negedge clk);
    state = DONE; @(negedge clk);
    state = IDLE; @(negedge clk);
    state = DONE; @(negedge clk);
    $display("%0.2f", c.get_coverage());
    $finish;
  end
endmodule
`);
  // (start: IDLE => RUN; long_run: RUN four times; steps: RUN => DONE, not IDLE => DONE (illegal): state 3 of 4 bins;
  // loads (0001_????): 8'h13 sampled from 15 ns, 100; (75 + 100) / 2)
  assert.deepEqual(out, ['87.50']);
  assert.deepEqual(other, ['error: illegal bin skip of coverpoint state in covergroup fsm_cg hit at 75 ns: values 0 => 2', 'note: simulation finished ($finish) at 80 ns']);
});

// part 3b: a covergroup's arguments, a class's covergroups (IEEE 1800-2017 19.3, 19.4)
const ARGS = `module tb;
  logic [3:0] v;
  covergroup cg (int lo, int hi) with function sample(logic [3:0] x);
    option.at_least = 1;
    cx: coverpoint x { bins in_range[] = {[lo:hi]}; bins above = {[hi+1:$]}; }
    cl: coverpoint x iff (x != lo);
  endgroup
  cg a = new(2, 4), b = new(5, 6);
  initial begin
    a.sample(2); a.sample(3); a.sample(9);
    b.sample(5); b.sample(5);
    $display("%0.2f %0.2f %0.2f", a.get_inst_coverage(), b.get_inst_coverage(), a.get_coverage());
  end
endmodule
`;
test('a covergroup\'s arguments: each object\'s bins made with its new(…)\'s values, read by its coverpoints too; the report merges the bins by name', () => {
  // (a(2, 4): cx's in_range[2..4] and above, 2, 3 and 9 hit: 3/4; cl (x != 2): 3 and 9 of 16; b(5, 6): in_range[5] of
  // 3, cl none (x == 5): (33.33 + 0) / 2; get_coverage(): their mean)
  assert.deepEqual(run(ARGS).out, ['43.75 16.67 30.21']);
  const g = report(ARGS.replace('initial begin', 'initial begin #1;')).groups[0];
  assert.deepEqual(g.points.map(p => `${p.name} ${p.bins.map(b => `${b.name}=${b.count}`).join(' ')}`).slice(0, 1), ['cx in_range[2]=1 in_range[3]=1 in_range[4]=0 above=1 in_range[5]=2 in_range[6]=0']);
  assert.equal(Math.round(g.coverage * 100) / 100, 30.21);
});

const EMBED = `class Pkt;
  rand bit [3:0] len;
  bit [1:0] kind;
  covergroup cg with function sample(bit last);
    cl: coverpoint len { bins small = {[0:3]}; bins big = {[4:15]}; }
    ck: coverpoint kind;
    cx: coverpoint last;
  endgroup
  covergroup cr (int top);
    coverpoint len { bins lo = {[0:top]}; bins hi = {[top+1:$]}; }
  endgroup
  function new(int top);
    cg = new;
    cr = new(top);
  endfunction
  function void put(bit [3:0] l, bit [1:0] k);
    len = l; kind = k;
    cg.sample(k == 3);
    cr.sample();
  endfunction
endclass
module tb;
  Pkt p = new(7);
  initial begin
    p.put(1, 0); p.put(9, 3); p.put(5, 1);
    $display("%0.2f %0.2f %0.2f", p.cg.get_inst_coverage(), p.cr.get_coverage(), $get_coverage());
  end
endmodule
`;
test('a class\'s covergroups: its objects\' properties covered, sampled by cg.sample(…), one with arguments; made in its constructor', () => {
  // (cg: len small (1) and big (9, 5), kind 0, 3, 1 of 4, last 0 and 1: (100 + 75 + 100) / 3; cr(7): lo (1, 5) and hi (9))
  assert.deepEqual(run(EMBED).out, ['91.67 100.00 95.83']);
  assert.deepEqual(report(EMBED.replace('initial begin', 'initial begin #1;')).groups.map(g => g.name), ['Pkt::cg', 'Pkt::cr']);
});

test('part 3b\'s errors', () => {
  const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errs('module tb;\n  logic [3:0] v;\n  covergroup g(ref logic [3:0] x);\n    coverpoint x;\n  endgroup\nendmodule\n'),
    ["error 3: a covergroup's ref arguments are not supported yet: pass the value (an input argument), or name the variable in the covergroup"]);
  assert.deepEqual(errs('module tb;\n  covergroup g(output int n);\n  endgroup\nendmodule\n'), ["error 2: a covergroup's argument 'n' is an input"]);
  assert.deepEqual(errs('class C;\n  bit b; logic clk;\n  covergroup g @(posedge clk);\n    coverpoint b;\n  endgroup\nendclass\nmodule tb; endmodule\n'),
    ["error 3: a class's covergroup sampled at an event is not supported yet: call its sample()"]);
  assert.deepEqual(errs('class C;\n  bit b;\n  covergroup g;\n    coverpoint b;\n  endgroup\nendclass\nmodule tb;\n  C c = new;\n  initial c.g = new;\nendmodule\n'),
    ["error 9: covergroup 'C::g' is made by new in a method of class 'C'"]);
  assert.deepEqual(errs('class C;\n  bit g;\n  covergroup g;\n  endgroup\nendclass\nmodule tb; endmodule\n'), ["error 3: 'g' is declared twice in class 'C'"]);
  assert.deepEqual(errs('class C;\n  covergroup g;\n    coverpoint zz;\n  endgroup\nendclass\nmodule tb; endmodule\n'), ["error 3: 'zz' is not declared"]);
  // (a bins made with new(…)'s values: its errors when it runs)
  const r = sim({ 't.sv': 'module tb;\n  covergroup g(int n) with function sample(bit [3:0] v);\n    coverpoint v { bins b[n] = {[0:15]}; }\n  endgroup\n  g h;\n  initial h = new(0);\nendmodule\n' }, 'tb', { allowErrors: true });
  assert.deepEqual(r.out, ["new of covergroup 'g'(0): bins b[0]: at least one bin (in tb/initial_6)"]);
});
