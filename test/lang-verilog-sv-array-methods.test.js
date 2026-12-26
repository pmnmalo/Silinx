// Verilog conformance: SystemVerilog's array methods (#8782, #8664 phase 1; IEEE 1800-2017 7.12): the locators (find…,
// min, max, unique), the ordering methods (reverse, sort, rsort, shuffle) and the reductions (sum, product, and, or,
// xor), with and without `with (…)`, its iterator `item` (or one named) and `item.index`, on queues, dynamic arrays,
// fixed arrays and associative arrays. The references: the standard's examples' values, and random arrays run through
// JavaScript's own filter, sort and reduce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';

// a SystemVerilog test bench's printed lines, its warnings and diagnostics (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('the locators: find…, min, max, unique, with item, a named iterator and item.index (7.12.1)', () => {
  assert.deepEqual(run(`module tb;
  int q[$] = {5, 2, 8, 2, 9};
  int r[$];
  initial begin
    r = q.find with (item > 4); $display("%p", r);
    r = q.find_index with (item == 2); $display("%p", r);
    r = q.find_first(x) with (x < 5); $display("%p", r);
    r = q.find_first_index with (item > 100); $display("%0d", r.size());
    r = q.find_last with (item.index < 3); $display("%p", r);
    r = q.find_last_index with (item == 2); $display("%p", r);
    r = q.min(); $display("%p", r);
    r = q.max; $display("%p", r);
    r = q.min with (item % 4); $display("%p", r);
    r = q.unique(); $display("%p", r);
    r = q.unique_index with (item % 2); $display("%p", r);
  end
endmodule`), ['\'{5, 8, 9}', '\'{1, 3}', '\'{2}', '0', '\'{8}', '\'{3}', '\'{2}', '\'{9}', '\'{8}', '\'{5, 2, 8, 9}', '\'{0, 1}']);
});

test('the ordering methods and the reductions; a fixed array and strings (7.12.2, 7.12.3)', () => {
  assert.deepEqual(run(`module tb;
  int q[$] = {5, 2, 8, 2, 9};
  int a[1:4];
  byte b[] = new[3];
  string s[$] = {"pear", "fig", "apple"};
  int r[$];
  initial begin
    a[1] = 3; a[2] = 1; a[3] = 4; a[4] = 1; b[0] = 100; b[1] = 100; b[2] = 100;
    $display("%0d %0d %0d %0d", q.sum(), q.product(), a.sum, q.sum() with (item * 2));
    $display("%0d %0d %0d", q.and(), q.or(), q.xor());
    $display("%0d %0d", b.sum(), b.sum() with (int'(item)));
    r = a.find_index with (item == 1); $display("%p", r);
    q.sort(); $display("%p", q);
    q.rsort(); $display("%p", q);
    q.reverse(); $display("%p", q);
    a.rsort; $display("%p", a);
    s.sort with (item.len()); $display("%p", s);
    s.rsort(); $display("%p", s);
    q.shuffle(); $display("%0d %0d", q.size(), q.sum());
  end
endmodule`), ['26 1440 9 52', '0 15 4', '44 300', '\'{2, 4}', '\'{2, 2, 5, 8, 9}', '\'{9, 8, 5, 2, 2}', '\'{2, 2, 5, 8, 9}',
    '\'{4, 3, 1, 1}', '\'{"fig", "pear", "apple"}', '\'{"pear", "fig", "apple"}', '5 26']);
});

test("an associative array's locators and reductions: its elements in its keys' order, item.index its key", () => {
  assert.deepEqual(run(`module tb;
  int m[string];
  int r[$];
  string k[$];
  initial begin
    m["b"] = 6; m["a"] = 1; m["c"] = 3;
    r = m.find with (item > 2); $display("%p %0d", r, m.sum());
    k = m.find_index with (item > 2); $display("%p", k);
    k = m.find_first_index with (item.index > "a"); $display("%p", k);
  end
endmodule`), ['\'{6, 3} 10', '\'{"b", "c"}', '\'{"b"}']);
});

test('random arrays: find, sort, rsort, unique, min, max and sum against JavaScript', () => {
  let seed = 7120;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 6; round++) {
    const xs = Array.from({ length: 1 + rnd(12) }, () => rnd(41) - 20), lim = rnd(21) - 10;
    const p = a => `'{${a.join(', ')}}`;
    const out = run(`module tb;
  int q[$] = {${xs.join(', ')}};
  int r[$];
  initial begin
    r = q.find with (item > ${lim}); $display("%p", r);
    r = q.find_index with (item <= ${lim}); $display("%p", r);
    r = q.unique(); $display("%p", r);
    r = q.min(); $display("%p", r);
    r = q.max(); $display("%p", r);
    $display("%0d %0d", q.sum(), q.sum() with (item * item));
    q.sort(); $display("%p", q);
    q.rsort() with (item % 5); $display("%p", q);
  end
endmodule`);
    const sorted = xs.slice().sort((a, b) => a - b);
    const mod5 = sorted.map((x, k) => [x % 5, k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]).map(([, k]) => sorted[k]);
    assert.deepEqual(out, [p(xs.filter(x => x > lim)), p(xs.flatMap((x, k) => (x <= lim ? [k] : []))), p([...new Set(xs)]),
      p([Math.min(...xs)]), p([Math.max(...xs)]), `${xs.reduce((s, x) => s + x, 0)} ${xs.reduce((s, x) => s + x * x, 0)}`,
      p(sorted), p(mod5)], `round ${round}: ${xs}`);
  }
});

test("the array methods' errors at elaboration", () => {
  const msgs = text => diags({ 't.sv': `module tb; int q[$]; int m[string]; int r[$]; int n; initial begin ${text} end endmodule` }).map(d => d.message);
  assert.deepEqual(msgs('r = q.find();'), ["find() needs a 'with (…)' clause: the elements it looks for"]);
  assert.deepEqual(msgs('q.reverse() with (item);'), ["reverse() takes no 'with' clause"]);
  assert.deepEqual(msgs('r = q.find(1) with (item > 0);'), ["a queue's find() takes the name of its iterator, or no argument"]);
  assert.deepEqual(msgs('m.sort();'), ['an associative array has no sort(): its keys keep it in order']);
  assert.deepEqual(msgs('n = q.size() with (item);'), ["size() takes no 'with' clause"]);
});

test("synthesis refuses an array method, even of a fixed array", () => {
  const text = 'module q(output [7:0] y); wire [7:0] a [0:3]; assign y = a.sum(); endmodule';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /SystemVerilog's array method sum\(\) cannot be synthesized: it belongs to a test bench/);
});

test('Check Syntax reads the array methods in a .sv file, and warns of `with` in a .v file', () => {
  const tb = 'module tb; int q[$]; int n; initial begin q.sort(); n = q.sum() with (item + 1); $display("%0d", n); end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => d.message), [
    "SystemVerilog construct 'int' in a Verilog file: rename it .sv", "SystemVerilog construct '[$]' in a Verilog file: rename it .sv",
    "SystemVerilog construct 'with' in a Verilog file: rename it .sv",
  ]);
});
