// Silinx - $test$plusargs and $value$plusargs (IEEE 1800-2017 21.6, #9118): the run's plusargs (the simulator's option
// `plusargs`, Simulate's Simulation Properties: each without its +), the first that begins with the string, or with the
// format's text before its %, its rest read as $sscanf reads it (%s: all of it); none given, 0 and the variable as it was;
// their errors. UVM reads +UVM_TESTNAME so (test/mcp-uvm.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { Simulator } from '../core/simulator.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (the classes' methods: loaded as the app's compiles await them)

const TB = `module tb;
  string t = "none";
  int n = 5;
  logic [7:0] h = 0, b = 0;
  initial begin
    $display("verbose %0d", $test$plusargs("VERB"));
    $display("absent %0d", $test$plusargs("NOPE"));
    $display("test %0d %s", $value$plusargs("UVM_TESTNAME=%s", t), t);
    $display("n %0d %0d", $value$plusargs("N=%d", n), n);
    $display("m %0d %0d", $value$plusargs("M=%d", n), n);
    $display("h %0d %h", $value$plusargs("H=%h", h), h);
    $display("b %0d %b", $value$plusargs("B=%b", b), b);
  end
endmodule
`;
function run(plusargs) {
  const lib = compile([{ path: 'tb.sv', text: TB }]), d = elaborate(lib, 'tb');
  assert.deepEqual([...lib.errors, ...d.diags].map(e => e.message), []);
  const s = new Simulator(d, plusargs ? { plusargs } : {});
  s.run(10);
  return s.log.filter(e => e.kind === 'print').map(e => e.text);
}

test('#9118 no plusargs: $test$plusargs 0, $value$plusargs 0 and its variable as it was', () => {
  assert.deepEqual(run(), ['verbose 0', 'absent 0', 'test 0 none', 'n 0 5', 'm 0 5', 'h 0 00', 'b 0 00000000']);
});

test('#9118 the run\'s plusargs: a prefix\'s; the first that matches; %s all the rest, spaces too; %d, %h, %b read', () => {
  assert.deepEqual(run(['VERBOSE', 'UVM_TESTNAME=my test', 'UVM_TESTNAME=other', 'N=-42', 'H=fF', 'B=101']),
    ['verbose 1', 'absent 0', 'test 1 my test', 'n 1 -42', 'm 0 -42', 'h 1 ff', 'b 1 00000101']);
  // (a plusarg that begins with the string, not one the string begins with)
  assert.deepEqual(run(['VER']).slice(0, 1), ['verbose 0']);
});

test('#9118 their errors: $test$plusargs takes a string, $value$plusargs a format and a variable', () => {
  const errs = body => simulate([{ path: 't.sv', text: `module tb; int v;\ninitial begin ${body} end\nendmodule\n` }], 'tb', { until: 10 }).errors.map(e => `${e.line}: ${e.message}`);
  assert.deepEqual(errs('v = $test$plusargs();'), ['2: $test$plusargs takes a string']);
  assert.deepEqual(errs('v = $test$plusargs("A", "B");'), ['2: $test$plusargs takes a string']);
  assert.deepEqual(errs('v = $value$plusargs("A=%d");'), ['2: $value$plusargs takes a format and the variable it assigns']);
});
