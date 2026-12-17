// Verilog conformance: SystemVerilog's events in test benches (#8814, #8664 phase 3; IEEE 1800-2017 15.5): a named
// event's e.triggered, true for the rest of the time step it was triggered in (so a wait that starts after the trigger,
// in the same time step, still goes on: 15.5.3), and ->> e, the trigger in the nonblocking region (15.5.1); an event
// assigned another or null, and wait_order, refused by name. The reference: the order and times the standard gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';

// a SystemVerilog test bench's printed lines, its warnings (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('e.triggered: true in the time step of its trigger, before or after the wait starts; false at the next one', () => {
  // (the two waits go on in the same time step, in an order the standard leaves open: compared sorted)
  const out = run(`module tb;
  event e;
  initial begin
    fork
      begin #5 -> e; end
      begin #5 wait (e.triggered); $display("after at %0t", $time); end
      begin #4 wait (e.triggered); $display("before at %0t", $time); end
      begin #6 $display("next %0d", e.triggered); end
    join
    #1 $display("later %0d", e.triggered);
  end
endmodule
`);
  assert.deepEqual([...out.slice(0, 2).sort(), ...out.slice(2)], ['after at 5', 'before at 5', 'next 0', 'later 0']);
});

test('e.triggered of a trigger at time 0', () => {
  assert.deepEqual(run(`module tb;
  event go;
  initial -> go;
  initial begin
    wait (go.triggered);
    $display("go at %0t", $time);
  end
endmodule
`), ['go at 0']);
});

test('->> e: the trigger after the blocking assignments of its time step (in the nonblocking region)', () => {
  assert.deepEqual(run(`module tb;
  event f;
  int n = 0;
  initial begin
    #7 ->> f;
    $display("nb %0d at %0t", f.triggered, $time);
    n = 1;
  end
  initial begin
    @(f);
    $display("got f at %0t, n %0d", $time, n);
  end
endmodule
`), ['nb 0 at 7', 'got f at 7, n 1']);
});

test('the errors: an event assigned another or null, -> and .triggered of a value, wait_order', () => {
  const errs = body => diags({ 't.sv': `module tb;\n  event e, f; int i;\n  ${body}\nendmodule\n` }).map(d => `${d.severity} ${d.line}: ${d.message}`);
  assert.deepEqual(errs('initial e = f;'), ["error 3: event 'e' is triggered by -> e: it is not assigned another event or null"]);
  assert.deepEqual(errs('initial e = null;'), ["error 3: event 'e' is triggered by -> e: it is not assigned another event or null"]);
  assert.deepEqual(errs('initial -> i;'), ["error 3: 'i' is not an event: -> triggers a named event"]);
  assert.deepEqual(errs('initial if (i.triggered) ;'), ["error 3: 'triggered' is a named event's: 'i' is not an event"]);
  assert.deepEqual(errs('initial wait_order (e, f);'), ['error 3: wait_order is not supported: wait for each event in turn, @(a); @(b);']);
});

test('->> in a Verilog file: Check Syntax names it SystemVerilog; -> is Verilog\'s', () => {
  const tb = 'module tb; event e; initial begin -> e; ->> e; end endmodule';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity}: ${d.message}`),
    ["warning: SystemVerilog construct '->>' in a Verilog file: rename it .sv"]);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb.replace(' ->> e;', '') }] }).diags, []);
});
