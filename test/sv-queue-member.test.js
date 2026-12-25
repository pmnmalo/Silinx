// A part of an element written, of a queue, a dynamic or an associative array (#10467; IEEE 1800-2017 7.5, 7.8, 7.10): a
// struct's member, its bits, q[0].n = 9, stopped the simulation ("invalid assignment target svq"), and the bits of an
// associative array's vector, m[3][3:0] = 9, changed nothing, with no message. The reference is the same writes to an
// unpacked array of a fixed size.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';

function run(decls, stmts) {
  const files = { 't.sv': `module tb;\n${decls}\ninitial begin\n${stmts}\nend\nendmodule` }, r = sim(files);
  assert.deepEqual(r.sim.log.filter((e) => e.kind === 'warning').map((e) => e.text), [], 'no warnings');
  assert.deepEqual(diags(files).map((d) => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.sim.log.map((l) => l.text).join('; ');
}
const REC = `typedef struct { int k; } sub_t;
typedef struct packed { logic [3:0] hi, lo; } pair_t;
typedef struct { int n; logic [7:0] v; pair_t p; sub_t s; } rec;
rec e, o; int i = 0;
task set(output int x); x = 9; endtask
function int first(); $display("called"); return 0; endfunction
`;
const E0 = "e.n = 5; e.v = 8'h50; e.p = 8'h21; e.s.k = 6;";
const ARRAYS = {
  'a queue': ['rec q[$];', 'q.push_back(e); q.push_back(e);'],
  'a dynamic array': ['rec q[];', 'q = new[2]; q[0] = e; q[1] = e;'],
  'an associative array': ['rec q[int];', 'q[0] = e; q[1] = e;'],
  'an associative array of strings': ['rec q[string];', 'q["0"] = e; q["1"] = e;', (s) => s.replace(/q\[(\d)\]/g, 'q["$1"]')],
};
const FIXED = ['rec q[0:1];', 'q[0] = e; q[1] = e;'];
const WRITES = {
  'a member': 'q[0].n = 9;', 'the other element\'s': 'q[1].n = 9;', '+=': 'q[0].n += 9;', '++': 'q[0].n++;', 'its bits': 'q[0].v[3:0] = 9;', 'a bit': 'q[0].v[2] = 1;',
  'an indexed part': 'q[0].v[0 +: 4] = 7;', 'a packed struct\'s field': 'q[0].p.lo = 9;', 'a nested struct\'s member': 'q[0].s.k = 9;', 'a nested struct': 'q[0].s = q[1].s; q[1].s.k = 7;',
  'a concatenation of two': "{q[0].n, q[1].n} = 64'h0000000700000009;", '<=': 'q[0].n <= 9; #1;', 'a task\'s output': 'set(q[0].n);', 'a copy made before': 'o = q[0]; q[0].n = 9; $display("%0d", o.n);',
};
const show = (at) => `$display("%0d %h %h %0d, %0d %h %h %0d, %0d", ${[0, 1].flatMap((k) => ['n', 'v', 'p', 's.k'].map((m) => at(`q[${k}].${m}`))).join(', ')}, e.n);`;
for (const [array, [decl, init, at = (s) => s]] of Object.entries(ARRAYS)) {
  test(`#10467 ${array} of structs: each write of a part of an element, as a fixed array's`, () => {
    for (const [what, w] of Object.entries(WRITES)) {
      const want = run(REC + FIXED[0], `${E0} ${FIXED[1]} ${w} ${show((s) => s)}`);
      assert.equal(run(REC + decl, `${E0} ${init} ${at(w)} ${show(at)}`), want, what);
      assert.notEqual(want, run(REC + FIXED[0], `${E0} ${FIXED[1]} ${show((s) => s)}`), 'it writes');
    }
  });
}

test('#10467 the index: a variable, $, a function called once; outside the array nothing changes', () => {
  const d = `${REC}rec q[$];`, two = `${E0} q.push_back(e); q.push_back(e);`, n = '$display("%0d %0d %0d", q[0].n, q[1].n, q.size());';
  assert.equal(run(d, `${two} i = 1; q[i].n = 9; ${n}`), '5 9 2');
  assert.equal(run(d, `${two} q[$].n = 9; ${n}`), '5 9 2');
  assert.equal(run(d, `${two} q[first()].n = 9; ${n}`), 'called; 9 5 2');
  assert.equal(run(d, `${two} q[5].n = 9; q[-1].n = 9; ${n}`), '5 5 2');
});

test('#10467 a copy of the array keeps its elements', () => {
  assert.equal(run(`${REC}rec q[$], p[$];`, `${E0} q.push_back(e); p = q; q[0].n = 9; $display("%0d %0d", p[0].n, q[0].n);`), '5 9');
  assert.equal(run(`${REC}rec q[int], p[int];`, `${E0} q[3] = e; p = q; q[3].n = 9; $display("%0d %0d", p[3].n, q[3].n);`), '5 9');
});

test('#10467 an associative array\'s vectors written in part; a key it has not is added, from the default', () => {
  const d = 'logic [7:0] m[int]; integer x; typedef int im[int]; im q[$]; im a;';
  assert.equal(run(d, 'm[3] = 8\'h50; m[3][0] = 1; $display("%h", m[3]); m[3][3:0] = 9; $display("%h", m[3]); m[3][7 -: 4]++; $display("%h", m[3]);'), '51; 59; 69');
  assert.equal(run(d, 'm[3][3:0] = 9; $display("%0d %h", m.num(), m[3]);'), '1 x9');
  assert.equal(run(d, "m = '{default: 8'h50}; m[2][3:0] = 9; $display(\"%h %h %0d\", m[2], m[7], m.num());"), '59 50 1');
  assert.equal(run(d, 'm[1] = 8\'h50; m[x][0] = 1; $display("%0d %h", m.num(), m[1]);'), '1 50');   // (an unknown key: nothing)
  assert.equal(run(d, 'a[5] = 1; q.push_back(a); q[0][5] = 9; q[0][6] = 7; $display("%0d %0d %0d", q[0][5], q[0][6], a[5]);'), '9 7 1');
  assert.equal(run(`${REC}rec q[int];`, 'q[4].n = 9; $display("%0d %0d %h", q.num(), q[4].n, q[4].v);'), '1 9 xx');
});

test('#10467 a class\'s arrays, by its method and through a handle; a task\'s own; a wait on a member', () => {
  const c = 'typedef struct { int n; } r; class C; r q[$]; r m[string]; function void f(); r e; e.n = 4; q.push_back(e); q[0].n = 9; m["a"].n = 7; endfunction endclass C c;';
  assert.equal(run(c, 'c = new; c.f(); $display("%0d %0d", c.q[0].n, c.m["a"].n); c.q[0].n = 3; c.m["a"].n++; $display("%0d %0d", c.q[0].n, c.m["a"].n);'), '9 7; 3 8');
  const t = 'typedef struct { int n; } r; task automatic t(); r e; r q[$]; r m[int]; q.push_back(e); q[0].n++; m[4].n += 5; $display("%0d %0d %0d", q[0].n, m[4].n, m.num()); endtask';
  assert.equal(run(t, 't(); t();'), '1 5 1; 1 5 1');
  assert.equal(run('typedef struct { int n; } r; r e; r q[$];', 'q.push_back(e); fork begin wait (q[0].n == 9); $display("woken at %0t", $time); end begin #3 q[0].n = 9; end join'), 'woken at 3');
});

test('#10467 synthesis refuses them, with the same message as a whole element', () => {
  for (const [d, w] of [['int_rec q[$];', 'q[0].n = a;'], ['int_rec q[int];', 'q[0].n = a;'], ['logic [7:0] q[int];', 'q[0][3:0] = a;'], ['logic [7:0] q[$];', 'q[0] = a;']]) {
    const text = `module c(input logic [3:0] a, output logic [3:0] y);\ntypedef struct { int n; } int_rec;\n${d}\nalways_comb begin ${w} y = a; end\nendmodule`;
    let message = null;
    try { toVerilog(frontEnd([{ path: 'c.sv', lang: 'verilog', text }], 'c').design); } catch (e) { message = e.message; }
    assert.equal(message, 'assignment to an element of an array expression', w);
  }
});
