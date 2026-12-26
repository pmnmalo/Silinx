// An associative array printed whole (#10563): $display, %p and $sformatf stopped the simulation with an internal error. It
// is written as IEEE 1800-2017's %p writes it (21.2.1), an assignment pattern of its keys and values, in its keys' order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';

function run(decls, stmts) {
  const files = { 't.sv': `module tb;\n${decls}\ninitial begin\n${stmts}\nend\nendmodule` }, r = sim(files);
  assert.deepEqual(r.log.filter((e) => e.kind === 'warning').map((e) => e.text), [], 'no warnings');
  assert.deepEqual(diags(files).map((d) => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.log.map((l) => l.text);
}

test('#10563 an associative array printed by $display, %p, %0p, $sformatf, $write and $strobe', () => {
  const d = 'int m[int];', set = 'm[3] = 7; m[-1] = 5; m[20] = -2; ', want = '\'{-1:5, 3:7, 20:-2}';
  for (const p of ['$display("%p", m);', '$display("%0p", m);', '$display(m);', '$display("%s", $sformatf("%p", m));', '$write("%p", m);', '$strobe("%p", m); #1;']) assert.deepEqual(run(d, set + p), [want], p);
  assert.deepEqual(run(d, `${set}$display("m=%p, %0d keys", m, m.num());`), [`m=${want}, 3 keys`]);   // (the arguments after it in their places)
});

test('#10563 its keys strings, its values strings, vectors with x, reals and queues; empty', () => {
  assert.deepEqual(run('string t[string];', 't["b"] = "y"; t["a"] = "x z"; $display("%p", t);'), ['\'{"a":"x z", "b":"y"}']);
  assert.deepEqual(run('logic [7:0] b[string];', 'b["k"] = 8\'hxx; b["j"] = 8\'hf0; $display("%p", b);'), ['\'{"j":240, "k":x}']);
  assert.deepEqual(run('real r[int];', 'r[1] = 1.5; r[2] = 2.0; $display("%p", r);'), ['\'{1:1.5, 2:2}']);
  assert.deepEqual(run('int q[string][$];', 'q["a"].push_back(1); q["a"].push_back(2); $display("%p", q);'), ['\'{"a":\'{1, 2}}']);
  assert.deepEqual(run('int e[int];', '$display("%p", e);'), ['\'{}']);
});

test('#10563 an element of it, a queue and an array are printed as patterns too', () => {
  assert.deepEqual(run('int m[int]; int q[$]; int a[2];', 'm[3] = 7; q.push_back(3); a[1] = 2; $display("%0d %p %p", m[3], q, a);'), ['7 \'{3} \'{0, 2}']);
});
