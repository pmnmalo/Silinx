// Silinx - the covergroups' parser out of the start-up's bundle (#9104, #5093): verilog/parser-cover.js loads with
// SystemVerilog's other lazy modules (verilog/sv-interfaces-lazy.js), and the parser takes its methods the first time it
// reads a covergroup. A covergroup read before they are loaded is an error at its line (never a crash), the covergroup
// skipped and the rest read; once loaded, a module's, a file's and a class's covergroups are read and sampled as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../core/compile.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

const KEY = Symbol.for('silinx.svInterfaces');
// a run with the lazy module not loaded (the page's start before its background load ends)
async function unloaded(f) {
  const mod = await loadInterfaces();
  delete globalThis[KEY];
  try { return f(); } finally { globalThis[KEY] = mod; }
}
const run = text => simulate([{ path: 't.sv', text }], 'tb', { until: 1e6 });
const prints = r => r.sim.log.filter(l => l.kind === 'print').map(l => l.text);

const TB = `covergroup fcg with function sample(int v);
  coverpoint v { bins lo = {[0:3]}; bins hi = {[4:7]}; }
endgroup
class C;
  int x;
  covergroup ccg; coverpoint x { bins b[4] = {[0:3]}; } endgroup
  function new(); ccg = new; endfunction
endclass
module tb;
  logic clk = 0;
  logic [1:0] op;
  always #5 clk = ~clk;
  covergroup cg @(posedge clk);
    coverpoint op;
  endgroup
  cg c1 = new;
  fcg f = new;
  C o = new;
  initial begin
    for (int i = 0; i < 3; i++) begin op = i; @(negedge clk); end
    f.sample(1); f.sample(2);
    o.x = 0; o.ccg.sample(); o.x = 3; o.ccg.sample();
    $display("%0.2f %0.2f %0.2f", c1.get_coverage(), f.get_coverage(), o.ccg.get_coverage());
    $finish;
  end
endmodule
`;

// (first: no covergroup has been read in this process yet, so the parser has not taken the lazy module's methods)
test('#9104 a covergroup before SystemVerilog\'s lazy modules are loaded: an error at its line, the covergroup skipped, never a crash', async () => {
  const r = await unloaded(() => run(TB));
  // (then their names are no types, as a class's before its module is loaded: the same errors as those)
  const late = w => `${w}: SystemVerilog's ${w === 4 || w === 9 ? 'classes' : 'covergroups'} are not loaded yet: check the design again`;
  assert.deepEqual(r.errors.map(e => `${e.line}: ${e.message}`), [
    late(1), late(6), late(13),
    "16: expected '(' but found '='", "17: expected '(' but found '='",
    late(4), "18: unknown type 'C'", late(9),
    "21: 'f.sample' is not declared", "21: 'f.sample' is not declared",
    "22: 'o.x' is not declared", "22: 'o.ccg.sample' is not declared", "22: 'o.x' is not declared", "22: 'o.ccg.sample' is not declared",
    "23: function 'c1.get_coverage' is not declared",
  ]);
});

test('#9104 once loaded: a file\'s, a class\'s and a module\'s covergroups read and sampled, as before', async () => {
  await loadInterfaces();
  const r = run(TB);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.design.diags, [], 'no warnings');
  assert.deepEqual(prints(r), ['75.00 50.00 50.00']);
});
