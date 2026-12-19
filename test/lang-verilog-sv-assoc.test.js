// Verilog conformance: SystemVerilog's associative arrays (#8782, #8664 phase 1; IEEE 1800-2017 7.8, 7.9): keyed by a
// string, an integral type or any integral value ([*]), read and written by key, their methods, foreach over their keys
// in order. The references: the values the standard gives, and a random sequence of writes, deletes and walks run on a
// JavaScript Map with its keys sorted; synthesis refuses them, Check Syntax reads them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { hdlCheck } from '../core/hdl-check.js';

// a SystemVerilog test bench's printed lines, its warnings (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('an associative array keyed by a string: written, read, its methods, foreach in key order (7.8, 7.9)', () => {
  assert.deepEqual(run(`module tb;
  int age[string];
  string k;
  initial begin
    $display("%0d %0d", age.num(), age.exists("x"));
    age["bo"] = 30; age["ann"] = 25; age["cy"] = 40;
    $display("%0d %0d %0d %0d", age.num(), age["ann"], age.exists("bo"), age.exists("zz"));
    age["bo"] += 1; $display("%0d", age["bo"]);
    if (age.first(k)) $display("first %s", k);
    if (age.last(k)) $display("last %s", k);
    k = "bo"; if (age.next(k)) $display("next %s", k);
    k = "ann"; if (!age.prev(k)) $display("none before %s", k);
    k = "cy"; if (!age.next(k)) $display("none after %s", k);
    foreach (age[n]) $display("%s=%0d", n, age[n]);
    age.delete("bo"); age.delete("zz"); $display("%0d", age.size());
    age.delete(); $display("%0d", age.num());
  end
endmodule`), ['0 0', '3 25 1 0', '31', 'first ann', 'last cy', 'next cy', 'none before ann', 'none after cy', 'ann=25', 'bo=31', 'cy=40', '2', '0']);
});

test('integral keys: in numeric order, negative ones first; [*] takes any integral value; string elements', () => {
  assert.deepEqual(run(`module tb;
  byte sparse[int];
  int any[*];
  string name[integer];
  initial begin
    sparse[100] = 2; sparse[-5] = 1; sparse[3] = 3;
    foreach (sparse[j]) $display("[%0d]=%0d", j, sparse[j]);
    any[64'd1000000000000] = 7; any[2] = 8; $display("%0d %0d %0d", any[64'd1000000000000], any[2], any.num());
    name[7] = "seven"; name[1] = "one"; foreach (name[i]) $display("%0d %s %0d", i, name[i], name[i].len());
  end
endmodule`), ['[-5]=1', '[3]=3', '[100]=2', '7 8 2', '1 one 3', '7 seven 5']);
});

test('a random sequence of writes, deletes and walks against a JavaScript Map', () => {
  let seed = 8782;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const ref = new Map(), lines = [], expect = [];
  const sorted = () => [...ref.keys()].sort((a, b) => a - b);
  for (let k = 0; k < 100; k++) {
    const key = rnd(20) - 10, v = rnd(1000);
    switch (rnd(4)) {
      case 0: case 1: lines.push(`m[${key}] = ${v};`); ref.set(key, v); break;
      case 2: lines.push(`m.delete(${key});`); ref.delete(key); break;
      case 3: {
        lines.push(`k = ${key}; if (m.next(k)) $display("n %0d %0d", k, m[k]); else $display("n none");`);
        const nx = sorted().find(x => x > key);
        expect.push(nx === undefined ? 'n none' : `n ${nx} ${ref.get(nx)}`);
      }
    }
    lines.push('$display("%0d %0d", m.num(), m.exists(3));');
    expect.push(`${ref.size} ${ref.has(3) ? 1 : 0}`);
  }
  lines.push('foreach (m[i]) $display("%0d:%0d", i, m[i]);');
  expect.push(...sorted().map(x => `${x}:${ref.get(x)}`));
  assert.deepEqual(run(`module tb;\n  int m[int];\n  int k;\n  initial begin\n${lines.join('\n')}\n  end\nendmodule`), expect);
});

test("the methods an associative array has not, or used where they do not fit: the elaboration's errors", () => {
  const msgs = text => diags({ 't.sv': `module tb; int m[string]; int n; string k; initial begin ${text} end endmodule` }).map(d => d.message);
  assert.deepEqual(msgs('m.push_back(1);'), ["'push_back' is not a method of an associative array (num, size, exists, delete, first, last, next, prev)"]);
  assert.deepEqual(msgs('n = m.exists();'), ["an associative array's exists() takes 1 argument"]);
  assert.deepEqual(msgs('n = m.num(k);'), ["an associative array's num() takes no arguments"]);
  assert.deepEqual(msgs('m.num();'), ["an associative array's num() gives a value: use it in an expression"]);
  assert.deepEqual(msgs('n = m.delete("a");'), ["an associative array's delete() changes it: a statement, not a value"]);
});

test('synthesis refuses an associative array; Check Syntax reads one, and warns of it in a .v file', () => {
  const text = 'module q(output [7:0] y); int a[string]; assign y = a.num(); endmodule';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /a SystemVerilog dynamic array or queue cannot be synthesized: it belongs to a test bench/);
  const tb = 'module tb; int m[string]; int a[*]; initial begin m["x"] = 1; a[5] = 2; $display("%0d", m.num() + a.num()); end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }), { diags: [], info: ['Elaborating module <tb>: 2 signals, 1 process.'] });
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`), [
    "warning: SystemVerilog construct 'int' in a Verilog file: rename it .sv", "warning: SystemVerilog construct '[type]' in a Verilog file: rename it .sv",
    "warning: SystemVerilog construct 'string' in a Verilog file: rename it .sv", "warning: SystemVerilog construct '[*]' in a Verilog file: rename it .sv",
  ]);
});

test('#8782 a queue of strings written whole with other text of the same length: the change seen (it was taken as none)', () => {
  assert.deepEqual(run(`module tb;
  string q[$];
  initial begin q = {"a", "b"}; q = {"c", "d"}; $display("%s%s", q[0], q[1]); end
endmodule`), ['cd']);
});

test('#9032 an associative array of associative arrays: m[a][b] = v through its keys, an element\'s methods and fields', () => {
  // (before: m[a][b] = v stopped the run with an internal error, m[a][b].exists(k) was a parse error, w[a].push_back(x)
  // "'w[*]' is not declared"; UVM's uvm_copier and uvm_comparer keep m_recur_states[lhs][rhs][policy])
  assert.deepEqual(run(`module tb;
  typedef struct { int state; bit ret; } st_t;
  int m[string][string][int];
  int w[string][$];
  st_t s[string][int];
  initial begin
    m["a"]["b"][3] = 1; m["a"]["b"][4] = 2; m["a"]["c"][5] = 3;
    $display("%0d %0d %0d %0d", m.exists("a"), m["a"].exists("b"), m["a"]["b"].exists(3), m["a"]["x"].exists(1));
    $display("%0d %0d %0d %0d %0d", m["a"]["b"].num(), m["a"].num(), m["a"]["b"][4], m["z"]["q"][1], m.num());
    m["a"]["b"].delete(3);
    $display("%0d %0d", m["a"]["b"].num(), m["a"]["b"].exists(3));
    w["a"].push_back(5); w["a"].push_front(4);
    $display("%0d %0d %0d", w["a"].size(), w["a"][0], w.num());
    w["a"].delete(0);
    $display("%0d %0d", w["a"].size(), w["a"][0]);
    s["x"][1] = '{3, 1};
    $display("%0d %0d %0d", s["x"][1].state, s["x"][1].ret, s["x"][2].state);
    if (s["x"][1].state == 3) $display("yes");
  end
endmodule
`), ['1 1 1 0', '2 2 2 0 1', '1 0', '2 4 1', '1 5', '3 1 0', 'yes']);
});
