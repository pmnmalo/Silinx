// The element after a queue's last one written, q[$+1] = v (#10527; IEEE 1800-2017 7.10.1): appended, where it was ignored
// with no message. A write further out, or of a part of an element that is not there, changes nothing; a dynamic array
// does not grow, a bounded queue not past its bound.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';

function run(decls, stmts) {
  const files = { 't.sv': `module tb;
${decls}
initial begin
${stmts}
end
endmodule` }, r = sim(files);
  assert.deepEqual(r.sim.log.filter((e) => e.kind === 'warning').map((e) => e.text), [], 'no warnings');
  assert.deepEqual(diags(files).map((d) => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.sim.log.map((l) => l.text).join('; ');
}
const show = (q) => `$write("%0d:", ${q}.size()); foreach (${q}[k]) $write(" %0d", ${q}[k]); $display("");`;

test('#10527 q[$+1] = v and q[q.size()] = v append, to an empty queue too', () => {
  assert.equal(run('int q[$];', `q[0] = 5; q[$+1] = 6; q[q.size()] = 7; ${show('q')}`).trim(), '3: 5 6 7');
  assert.equal(run('int q[$]; int i = 0;', `repeat (4) begin q[i] = i * i; i++; end ${show('q')}`).trim(), '4: 0 1 4 9');
  assert.equal(run('int q[$] = \'{1, 2};', `q[$+1] += 5; q[0] = 9; ${show('q')}`).trim(), '3: 9 2 5');
});

test('#10527 further out, before the first, at an unknown index: nothing', () => {
  assert.equal(run('int q[$] = \'{1, 2}; integer x;', `q[3] = 9; q[-1] = 9; q[x] = 9; ${show('q')}`).trim(), '2: 1 2');
});

test('#10527 a dynamic array does not grow; a bounded queue keeps its bound', () => {
  assert.equal(run('int d[];', 'd = new[2]; d[0] = 1; d[1] = 2; d[2] = 3; $display("%0d %0d %0d", d.size(), d[0], d[1]);'), '2 1 2');
  assert.equal(run('int q[$:2];', `q[0] = 1; q[1] = 2; q[2] = 3; q[3] = 4; ${show('q')}`).trim(), '3: 1 2 3');
});

test('#10527 the value takes the element\'s type; an element of a struct, of a queue in an associative array, of a class', () => {
  assert.equal(run('byte q[$]; bit [3:0] b[$]; string s[$];', 'q[0] = 300; b[0] = 4\'b1x0z; s[0] = "ab"; s[$+1] = "c"; $display("%0d %b %s%s", q[0], b[0], s[0], s[1]);'), '44 1000 abc');
  const r = 'typedef struct { int n; } r; r q[$]; r e; int m[int][$];';
  assert.equal(run(r, 'e.n = 4; q[0] = e; q[$+1] = e; q[1].n = 5; e.n = 6; $display("%0d %0d %0d", q.size(), q[0].n, q[1].n);'), '2 4 5');
  assert.equal(run(r, 'q[0].n = 4; $display("%0d", q.size());'), '0');   // (a part of an element that is not there)
  assert.equal(run('logic [7:0] q[$];', 'q[0][3:0] = 4; $display("%0d", q.size());'), '0');
  assert.equal(run(r, 'm[7].push_back(1); m[7][1] = 2; m[7][3] = 4; $display("%0d %0d", m[7].size(), m[7][1]);'), '2 2');
  assert.equal(run('class C; int q[$]; function void f(int v); q[$+1] = v; endfunction endclass C c;', 'c = new; c.f(3); c.f(4); c.q[2] = 5; $display("%0d %0d %0d %0d", c.q.size(), c.q[0], c.q[1], c.q[2]);'), '3 3 4 5');
});

test('#10527 a copy keeps its elements, and an array in a queue does not grow', () => {
  assert.equal(run('int q[$] = \'{1}; int p[$]; typedef int two[0:1]; two t[$]; two v;', `p = q; q[$+1] = 2; ${show('p')} v[0] = 1; v[1] = 2; t[0] = v; t[0][1] = 7; t[0][2] = 8; $display("%0d %0d %0d", t.size(), t[0][0], t[0][1]);`).replace(/\n/g, ''), '1: 1; 1 1 7');
});
