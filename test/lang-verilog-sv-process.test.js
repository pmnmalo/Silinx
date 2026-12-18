// Silinx - SystemVerilog's process class (#8665, for Accellera's UVM; IEEE 1800-2017 9.7): process::self(), status(),
// kill(), await(), the random state; its errors at elaboration and at run time; a module named process still one; and
// event as a block's or a function's declaration.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (process is loaded with the classes, as the app's compiles await them)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const errs = body => simulate([{ path: 't.sv', text: `module tb;\n${body}\nendmodule\n` }], 'tb', { until: 1e9 }).errors.map(e => `${e.line}: ${e.message}`);

test('#8665 process: self(), status() through a thread\'s life, kill() of another thread, of itself, await()', () => {
  assert.deepEqual(run(`module tb;
  process p, q, me;
  string st;
  function automatic process mine(); return process::self(); endfunction
  initial begin
    me = process::self();
    $display("%0d %0d", me.status() == process::RUNNING, mine() == me);
    fork
      begin p = process::self(); #10 $display("p ends %0t", $time); end
      begin q = process::self(); forever #1; end
    join_none
    #2 $display("%0d %0d %0d", p.status() == process::WAITING, q.status(), process::KILLED);
    q.kill();
    $display("%0d", q.status() == process::KILLED);
    p.await();
    $display("%0d %0t", p.status() == process::FINISHED, $time);
    p.srandom(7); st = p.get_randstate(); p.set_randstate(st); $display("%0s", st);
    fork begin process r; r = process::self(); r.kill(); $display("never"); end join
    fork begin #5 me.kill(); end join_none
    #20 $display("never either");
  end
endmodule
`), ['1 1', '1 2 4', '1', 'p ends 10', '1 10', '7']);
});

test('#8665 process: its errors', () => {
  assert.deepEqual(errs('  process p; initial p = new;'), ['2: a process is not made by new: process::self() gives the running one']);
  assert.deepEqual(errs('  process p; initial begin p = process::self(); p.suspend(); end'), ["2: a process's suspend() is not supported yet"]);
  assert.deepEqual(errs('  process p; int a; initial begin p = process::self(); a = p.await(); end'), ["2: process's await is a task (it waits): call it as a statement"]);
  assert.deepEqual(errs('  process p; int a; initial begin p = process::self(); a = p.kill(); end'), ["2: process's kill returns nothing: call it as a statement"]);
  assert.deepEqual(errs('  process #(int) p;'), ['2: process has no parameters']);
  assert.deepEqual(errs('  process p; int a; initial a = p.foo();'), ["2: process has no method 'foo'"]);
  assert.deepEqual(errs('  process p; initial p = process::self(1);'), ['2: process::self() takes no arguments']);
  assert.deepEqual(errs('  int a; initial a = process::NOPE;'), ["2: 'process::NOPE' is not declared"]);
  // (in a .v file: read, with the warning that it is SystemVerilog's)
  const tb = 'module tb; process p; initial begin p = process::self(); $display("%0d", p.status()); end endmodule\n';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`),
    ["warning 1: SystemVerilog construct 'process' in a Verilog file: rename it .sv", "warning 1: SystemVerilog construct '::' in a Verilog file: rename it .sv"]);
  // (at run time: awaiting itself, a null handle, a state get_randstate never gave)
  const runtime = body => sim({ 't.sv': `module tb;\n${body}\nendmodule\n` }, 'tb', { allowErrors: true }).sim.log.filter(e => e.kind === 'error').map(e => e.text);
  assert.match(runtime('  process p; initial begin p = process::self(); p.await(); end').join(), /a process awaits itself: it would wait forever/);
  assert.match(runtime('  process p; initial p.kill();').join(), /null handle: its kill called/);
  assert.match(runtime('  process p; initial begin p = process::self(); p.set_randstate("x1"); end').join(), /set_randstate is given 'x1', not a state get_randstate gave/);
});

test('#8665 process: a module named process is still instantiated; a function may return a chandle or a process', () => {
  const r = sim({ 't.v': `module process(input a, output b); assign b = a; endmodule
module tb; wire a = 1, b; process u1(a, b); initial #1 $display("%b", b); endmodule
` });
  assert.deepEqual(r.out, ['1']);
  assert.deepEqual(run(`module tb;
  function chandle f(string r); return null; endfunction
  function automatic process g(); return process::self(); endfunction
  initial $display("%0d %0d", f("a") == null, g().status());
endmodule
`), ['1 1']);
});

test('#8665 event as a block\'s, a function\'s and a class method\'s declaration', () => {
  assert.deepEqual(run(`class K; function void reset(); event e; ->e; endfunction endclass
module tb;
  K k = new;
  task automatic t(); event d; ->d; endtask
  initial begin begin event x, y; ->x; end k.reset(); t(); $display("ok"); end
endmodule
`), ['ok']);
});
