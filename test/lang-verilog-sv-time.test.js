// Silinx - SystemVerilog's time literals (#8665, for Accellera's UVM; IEEE 1800-2017 5.8): 10ns, 1.5us, 2s… a number
// and its unit, scaled to the module's time unit and rounded to its precision, as a value and as a delay; and Check
// Syntax's warning in a .v file. The references: the values worked out by hand from each `timescale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('#8665 time literals: in the module\'s time unit, rounded to its precision, as values and delays', () => {
  assert.deepEqual(run(`\`timescale 1ns/1ps
module tb;
  time t; realtime r;
  initial begin
    t = 10ns; $display("%0d", t);
    #5ns $display("%0t", $time);
    t = 2s; $display("%0d", t);              // (UVM's default timeout, 9200s, is one)
    r = 1.5us; $display("%0.1f", r);
    r = 1500ps; $display("%0.1f", r);
    r = 1fs; $display("%0.3f", r);           // (under the precision: 0)
    r = 2_500ps; $display("%0.1f", r);
    #(1.25ns) $display("%0.2f", $realtime);
    if ($time == 6ns) $display("at 6ns");
  end
endmodule
`), ['10', '5000', '2000000000', '1500.0', '1.5', '0.000', '2.5', '6.25', 'at 6ns']);
  // (another time unit: the same literal another number; ms is not a name's start)
  assert.deepEqual(run(`\`timescale 1us/1ns
module tb;
  realtime r; int ms;
  initial begin r = 10ns; $display("%0.3f", r); r = 3ms; $display("%0.1f", r); ms = 4; $display("%0d", ms); end
endmodule
`), ['0.010', '3000.0', '4']);
});

test('#8665 time literals: Check Syntax\'s warning in a .v file', () => {
  const tb = 'module tb; initial #10ns $display("%0t", $time); endmodule\n';
  assert.deepEqual(hdlCheck({ path: 'tb.sv', sources: [{ path: 'tb.sv', text: tb }] }).diags, []);
  assert.deepEqual(hdlCheck({ path: 'tb.v', sources: [{ path: 'tb.v', text: tb }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`),
    ["warning 1: SystemVerilog construct 'time literal' in a Verilog file: rename it .sv"]);
});
