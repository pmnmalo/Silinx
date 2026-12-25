// Verilog conformance: SystemVerilog's dynamic arrays and queues (#8782, #8664 phase 1; IEEE 1800-2017 7.5, 7.10):
// declared (bounded too) and initialized, read and written by index ($ the last), sliced, joined with {…}, sized with
// new[], their methods, foreach and the array queries over them. The references: the values the standard gives, and a
// random sequence of a queue's operations run on a JavaScript array; synthesis refuses them, Check Syntax reads them.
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

test("a queue's methods, $ as its last index, slices and {…} (IEEE 1800-2017 7.10)", () => {
  assert.deepEqual(run(`module tb;
  int q[$];
  int x;
  initial begin
    $display("%0d", q.size());
    q.push_back(1); q.push_back(2); q.push_front(0);
    $display("%0d %0d %0d size %0d last %0d", q[0], q[1], q[2], q.size(), q[$]);
    x = q.pop_front(); $display("popped %0d left %0d first %0d", x, q.size(), q[0]);
    q.insert(1, 9); $display("%0d %0d %0d", q[0], q[1], q[2]);
    q.delete(1); $display("%0d %0d n=%0d", q[0], q[1], q.size());
    q = {q, 5, 6}; $display("n=%0d %0d %0d", q.size(), q[$], q[$-1]);
    q = q[1:$]; $display("n=%0d %0d", q.size(), q[0]);
    q[0] = 42; q[$] = 7; $display("%0d %0d", q[0], q[2]);
    q[9] = 1; $display("n=%0d", q.size());
    q.pop_back(); $display("n=%0d", q.size());
    x = q.pop_back(); $display("%0d n=%0d", x, q.size());
    q = {}; $display("n=%0d", q.size());
    q = {3, q, 4}; $display("%0d %0d n=%0d", q[0], q[1], q.size());
  end
endmodule`), [
    '0',
    '0 1 2 size 3 last 2',
    'popped 0 left 2 first 1',
    '1 9 2',
    '1 2 n=2',
    'n=4 6 5',
    'n=3 2',
    '42 7',
    'n=3',
    'n=2',
    '5 n=1',
    'n=0',
    '3 4 n=2',
  ]);
});

test('a dynamic array: new[n], new[n](a), size and delete; a bounded queue keeps its first max + 1 (7.5, 7.10.5)', () => {
  assert.deepEqual(run(`module tb;
  int d[];
  string s[] = new[2];
  byte b[$:2];
  initial begin
    $display("%0d %0d", d.size(), s.size());
    d = new[3]; d[1] = 7; $display("%0d n=%0d", d[1], d.size());
    d[0] = 5; d = new[5](d); $display("%0d %0d n=%0d", d[0], d[1], d.size());
    d = new[1](d); $display("%0d n=%0d", d[0], d.size());
    d.delete(); $display("n=%0d", d.size());
    s[0] = "ann"; s[1] = "bo"; $display("%s %s %0d", s[0], s[1], s[1].len());
    b.push_back(1); b.push_back(2); b.push_back(3); b.push_back(4); b.push_front(0);
    $display("n=%0d %0d %0d", b.size(), b[0], b[$]);
  end
endmodule`), ['0 2', '7 n=3', '5 7 n=5', '5 n=1', 'n=0', 'ann bo 2', 'n=3 0 2']);
});

test('foreach over a queue and a dynamic array, their array queries and declarations with a value', () => {
  assert.deepEqual(run(`module tb;
  int q[$] = {3, 1, 2};
  string s[] = new[2];
  initial begin
    foreach (q[i]) $display("q[%0d] = %0d", i, q[i]);
    $display("%0d %0d %0d %0d %0d %0d", $size(q), $left(q), $right(q), $low(q), $high(q), $increment(q));
    q = {}; foreach (q[i]) $display("never");
    s[0] = "a"; s[1] = "b"; foreach (s[k]) $display("%0d %s", k, s[k]);
  end
endmodule`), ['q[0] = 3', 'q[1] = 1', 'q[2] = 2', '3 0 2 0 2 -1', '0 a', '1 b']);
});

test("a random sequence of a queue's operations against a JavaScript array", () => {
  let seed = 8782;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const ref = [], lines = [], expect = [];
  for (let k = 0; k < 120; k++) {
    const v = rnd(100), i = rnd(6) - 1;
    switch (rnd(7)) {
      case 0: lines.push(`q.push_back(${v});`); ref.push(v); break;
      case 1: lines.push(`q.push_front(${v});`); ref.unshift(v); break;
      case 2: lines.push(`q.insert(${i}, ${v});`); if (i >= 0 && i <= ref.length) ref.splice(i, 0, v); break;
      case 3: lines.push(`q.delete(${i});`); if (i >= 0 && i < ref.length) ref.splice(i, 1); break;
      case 4: lines.push(`x = q.pop_front(); $display("f %0d", x);`); expect.push(`f ${ref.length ? ref.shift() : 0}`); break;
      case 5: lines.push(`x = q.pop_back(); $display("b %0d", x);`); expect.push(`b ${ref.length ? ref.pop() : 0}`); break;
      case 6: lines.push(`q[${i}] = ${v};`); if (i >= 0 && i <= ref.length) ref[i] = v; break;   // (at its size: appended, IEEE 1800-2017 7.10.1, #10527)
    }
    lines.push('$display("%0d %0d %0d", q.size(), q[0], q[$]);');
    // (an empty queue's pop and a missing element: int's default, 0, IEEE 1800-2017 7.10.1, 6.8, #8805)
    expect.push(`${ref.length} ${ref.length ? ref[0] : 0} ${ref.length ? ref[ref.length - 1] : 0}`);
  }
  assert.deepEqual(run(`module tb;\n  int q[$];\n  int x;\n  initial begin\n${lines.join('\n')}\n  end\nendmodule`), expect);
});

test("the methods a queue or a dynamic array has not, or used where they do not fit: the elaboration's errors", () => {
  const msgs = text => diags({ 't.sv': `module tb; int q[$]; int d[]; int n; initial begin ${text} end endmodule` }).map(d => d.message);
  assert.deepEqual(msgs('n = q.total();'), ["'total' is not a method of a queue (size, delete, push_back, push_front, insert, pop_front, pop_back; the array methods: sum, find, sort…)"]);
  assert.deepEqual(msgs('d.push_back(1);'), ["'push_back' is not a method of a dynamic array (size, delete; the array methods: sum, find, sort…)"]);
  assert.deepEqual(msgs('n = q.size(1);'), ["a queue's size() takes no arguments"]);
  assert.deepEqual(msgs('d.delete(1);'), ["a dynamic array's delete() takes no arguments"]);
  assert.deepEqual(msgs('q.size();'), ["a queue's size() gives a value: use it in an expression"]);
  assert.deepEqual(msgs('n = q.push_back(1);'), ["a queue's push_back() changes it: a statement, not a value"]);
  assert.deepEqual(msgs('q = new[3];'), ['new[] makes a dynamic array: assign it to one']);
});

test('new[] of a negative size: a run-time error', () => {
  const r = sim({ 't.sv': 'module tb; int d[]; int n = -1; initial d = new[n]; endmodule' }, 'tb', { allowErrors: true });
  assert.deepEqual(r.log.filter(l => l.kind === 'error').map(l => l.text.replace(/ \(in .*\)$/, '')), ["new[-1]: a dynamic array's size is 0 or more"]);
});

test('synthesis refuses a queue; Check Syntax reads one, and warns of it in a .v file', () => {
  const text = 'module q(output [7:0] y); int a[$]; assign y = a.size(); endmodule';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /a SystemVerilog dynamic array or queue cannot be synthesized: it belongs to a test bench/);
  const tb = 'module tb; int q[$]; int d[]; initial begin q.push_back(1); d = new[2]; $display("%0d", q.size() + d.size()); end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }), { diags: [], info: ['Elaborating module <tb>: 2 signals, 1 process.'] });
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct 'int' in a Verilog file: rename it .sv", "warning: SystemVerilog construct '[$]' in a Verilog file: rename it .sv",
      "warning: SystemVerilog construct '[]' in a Verilog file: rename it .sv"]);
});
