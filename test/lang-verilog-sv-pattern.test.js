// Silinx - SystemVerilog's assignment patterns, '{…} (#8665, for Accellera's UVM; IEEE 1800-2017 10.9, 7.9.11):
// a queue's, a dynamic array's, an associative array's (its default), a struct's and a fixed array's; their errors.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (patterns are loaded with the classes, as the app's compiles await them)

// a test bench's printed lines, its warnings (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test("'{…} of a queue, a dynamic array, an associative array, a packed struct and a fixed array", () => {
  assert.deepEqual(run(`module tb;
  typedef struct { int lo; bit [3:0] hi; byte s; } r_t;
  int q[$]; int d[]; int m[string] = '{default: 7}; int n[int]; int a[3]; r_t r, r2;
  function automatic int qs(int x[$]); return x.size(); endfunction
  initial begin
    q = '{1, 2, 3}; d = '{4, 5}; $display("%0d %0d %0d %0d", q[2], q.size(), d.size(), qs('{}));
    q = '{}; $display("%0d %0d", q.size(), qs('{8, 9}));
    m["a"] = 1; $display("%0d %0d %0d", m["a"], m["b"], m.num());
    m.delete("a"); $display("%0d %0d", m["a"], m.num()); m["c"] = 2; m.delete(); $display("%0d %0d", m["c"], m.num());
    n = '{1: 10, 5: 50}; $display("%0d %0d %0d", n.num(), n[1], n[5]);
    a = '{9, 8, 7}; $display("%0d %0d", a[0], a[2]); a = '{1: 4, default: 0}; $display("%0d %0d %0d", a[0], a[1], a[2]);
    r = '{1, 2, 3}; r2 = '{hi: 5, default: 0}; $display("%0d %0d %0d %0d %0d", r.lo, r.hi, r.s, r2.lo, r2.hi);
    r = '{lo: -1, hi: 20, s: 3}; $display("%0d %0d", r.lo, r.hi);
  end
endmodule
`), ['3 3 2 0', '0 2', '1 7 1', '7 0', '7 0', '2 10 50', '9 7', '0 4 0', '1 2 3 0 5', '-1 4']);
});

test("'{…}'s errors: its count, keys and positions mixed, a key its target has not, a target that takes none", () => {
  const errs = body => simulate([{ path: 't.sv', text: `module tb;\n  typedef struct { int lo; bit [3:0] hi; } r_t;\n  int q[$]; int m[string]; int a[3]; r_t r; bit [7:0] v;\n${body}\nendmodule\n` }], 'tb', { until: 10 })
    .errors.map(e => `${e.line}: ${e.message}`);
  const W = "4: an assignment pattern '{…}";
  assert.deepEqual(errs("initial a = '{1, 2};"), [`${W} of an array of 3 elements lists 2`]);
  assert.deepEqual(errs("initial r = '{1, 2, 3};"), [`${W} of a struct of 2 fields lists 3`]);
  assert.deepEqual(errs("initial q = '{0: 1};"), [`${W} of a queue lists its elements: no keys`]);
  assert.deepEqual(errs("initial m = '{1, 2};"), [`${W} of an associative array lists its entries, key: value`]);
  assert.deepEqual(errs("initial r = '{x: 1};"), [`${W}: the struct has no field 'x'`]);
  assert.deepEqual(errs("initial a = '{default: 1, default: 2};"), [`${W} has one default: at most`]);
  assert.deepEqual(errs("initial a = '{0: 1, 2};"), [`${W} is either positional or keyed: not both`]);
  const none = `${W} takes its target's type: a queue's, a dynamic or associative array's, a struct's or a fixed array's`;
  assert.deepEqual(errs("initial v = '{1};"), [none]);
  assert.deepEqual(errs('initial $display("%0d", \'{1});'), [none]);
});

test("'{…} in a Verilog file: Check Syntax names it SystemVerilog", () => {
  const tb = 'module tb; integer a[2]; initial begin a = \'{1, 2}; $display("%0d", a[1]); end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct ''{…}' in a Verilog file: rename it .sv"]);
});
