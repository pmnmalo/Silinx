// Verilog conformance: SystemVerilog's clocking blocks in an interface (#8836 part 3, #8664 phase 6; IEEE 1800-2017
// 14, 25.5): an interface's clocking blocks, a modport that lists one (clocking cb), bus.cb.x in the module that holds
// the instance, p.cb.x through an interface port, v.cb.x and @(v.cb) through a virtual interface; a clocking block's
// signal given a name (input x = a); their errors. The reference: the cycles and values counted by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (clocking blocks are loaded with the interfaces and the classes, as the app's compiles await them)

function run(text, top = 'tb') {
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return sim({ 't.sv': text }, top, { allowErrors: true }).sim.log.map(e => (e.kind === 'print' ? e.text : `${e.kind}: ${e.text}`));
}
const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);
const runErrors = text => sim({ 't.sv': text }, 'tb', { allowErrors: true }).sim.log.filter(e => e.kind === 'error').map(e => e.text);

const BUS = `interface bus_if (input logic clk);
  logic [7:0] data;
  logic valid, ready;
  clocking drv @(posedge clk);
    default output #1;
    output data, valid;
    input ready;
  endclocking
  clocking mon @(posedge clk);
    input data, valid, ready;
  endclocking
  modport tb (clocking drv, input clk);
  modport dut (input clk, data, valid, output ready);
endinterface
module dut (bus_if.dut b);
  always_ff @(posedge b.clk) b.ready <= b.valid;
endmodule
module driver (bus_if.tb b);
  initial begin
    @(b.drv) b.drv.data <= 8'd7; b.drv.valid <= 1;
    @(b.drv) b.drv.valid <= 0;
  end
endmodule
class monitor;
  virtual bus_if v;
  function new(virtual bus_if v); this.v = v; endfunction
  task run();
    repeat (4) begin @(v.mon); $display("%0t data=%0d valid=%0d ready=%0d", $time, v.mon.data, v.mon.valid, v.mon.ready); end
  endtask
endclass
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  bus_if bus (clk);
  dut d (.b(bus));
  driver r (.b(bus));
  monitor m;
  initial begin m = new(bus); m.run(); $finish; end
endmodule
`;
test('an interface\'s clocking blocks: a driver through a modport\'s, a monitor through a virtual interface\'s', () => {
  // (the driver drives data 7 and valid 1 at 6 ns (the edge at 5 plus #1), valid 0 at 16; the design's ready follows
  // valid a cycle later. The monitor samples before each edge: x at 5; 7, 1, x at 15; 7, 0, 1 at 25; 7, 0, 0 at 35)
  assert.deepEqual(run(BUS), ['5 data=x valid=x ready=x', '15 data=7 valid=1 ready=x', '25 data=7 valid=0 ready=1', '35 data=7 valid=0 ready=0',
    'note: simulation finished ($finish) at 35 ns']);
});

test('bus.cb.x in the module of the instance; a signal given a name (input now = a)', () => {
  const text = `interface bus_if (input logic clk);
  logic [3:0] a;
  logic b;
  clocking cb @(posedge clk);
    input now = a;
    output b;
  endclocking
endinterface
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  bus_if bus (clk);
  always @(posedge clk) bus.a <= bus.a + 1;
  initial bus.a = 0;
  initial begin
    @(bus.cb) bus.cb.b <= 1;
    #1 $display("%0t b=%0d", $time, bus.b);
    @(bus.cb) #1 $display("%0t now=%0d a=%0d", $time, bus.cb.now, bus.a);
    $finish;
  end
endmodule
`;
  // (b driven at 5 ns, #0; at 16 now is a's value before the edge at 15, 1, a 2 since it)
  assert.deepEqual(run(text), ['6 b=1', '16 now=1 a=2', 'note: simulation finished ($finish) at 16 ns']);
});

test('an interface\'s clocking blocks\' errors', () => {
  const I = (cb, mp = 'modport tb (clocking cb);') => `interface bus_if (input logic clk);\n  logic a, b;\n${cb}\n  ${mp}\nendinterface\n`;
  const CB = '  clocking cb @(posedge clk);\n    input a;\n    output b;\n  endclocking';
  const M = body => `module tb;\n  logic clk = 0;\n  bus_if bus (clk);\n${body}\nendmodule\n`;
  assert.deepEqual(errs(I('  clocking cb @(posedge clk);\n    input zz;\n  endclocking') + M('')), ["error 4: interface bus_if: clocking block cb: 'zz' is not a signal of the interface"]);
  assert.deepEqual(errs(I(CB, 'modport tb (clocking nope);') + M('')), ["error 7: interface bus_if: modport tb: 'nope' is not a clocking block of the interface"]);
  assert.deepEqual(errs(I('  clocking @(posedge clk);\n  endclocking', '') + M('')), ['error 3: interface bus_if: its clocking block has a name (clocking cb @(posedge clk); … endclocking)']);
  assert.deepEqual(errs(I('  clocking cb @(posedge clk);\n    input a;') + M('')), ['error 3: interface bus_if: a clocking block with no endclocking']);
  assert.deepEqual(errs(I(CB + '\n' + CB) + M('')), ['error 7: interface bus_if: clocking block cb is defined twice']);
  assert.deepEqual(errs(I(CB, 'modport tb (input a); modport m2 (clocking cb);') + 'module u (bus_if.tb p);\n  initial @(p.cb);\nendmodule\n' + M('  u x (.p(bus));')),
    ["error 10: clocking block cb is not in interface bus_if's modport tb"]);
  assert.deepEqual(errs(I(CB) + M('  virtual bus_if v = bus;\n  initial v.cb.a <= 1;')), ["error 13: 'a' is an input of clocking block v.cb: it is read, not driven"]);
  assert.deepEqual(errs(I(CB) + M('  virtual bus_if v = bus;\n  initial $display(v.cb.zz);')), ["error 13: 'zz' is not a signal of clocking block v.cb"]);
  assert.deepEqual(errs(I(CB) + M('  virtual bus_if v = bus;\n  initial @(posedge v.cb);')), ['error 13: @(posedge v.cb): a clocking block is waited on as @(v.cb)']);
  // (a modport's virtual interface given another modport: its clocking block's event's signal and the block missing)
  assert.deepEqual(errs(I(CB, 'modport tb (input a); modport m2 (clocking cb);') + M('  virtual bus_if.m2 v = bus.tb;')),
    ["error 12: a virtual interface bus_if.m2 takes an instance with signal 'clk': 'bus.tb' has none"]);
  // (a null virtual interface's clocking block: when it runs)
  assert.deepEqual(runErrors(I(CB) + M('  virtual bus_if v;\n  initial @(v.cb);')), ["null virtual interface: its clocking block 'cb' waited on (in tb/initial_13)"]);
  assert.deepEqual(runErrors(I(CB) + M('  virtual bus_if v;\n  initial v.cb.b <= 1;')), ["null virtual interface: its clocking block 'cb' driven (in tb/initial_13)"]);
  assert.deepEqual(runErrors(I(CB) + M('  virtual bus_if v;\n  initial $display(v.cb.a);')), ["null virtual interface: its clocking block 'cb' read (in tb/initial_13)"]);
});

test('a design whose interface has a clocking block is synthesized: the block, the test bench\'s, is left out', () => {
  const text = BUS.slice(0, BUS.indexOf('module driver'));
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text: text.replace('module dut (bus_if.dut b);', 'module top (input logic clk, input logic v, output logic r);\n  bus_if b (clk);\n  assign b.valid = v;\n  assign r = b.ready;\n  dut d (.b(b));\nendmodule\nmodule dut (bus_if.dut b);') }], 'top');
  const v = toVerilog(design);
  assert.match(v.text, /module top/);
  assert.deepEqual([...design.diags, ...v.warnings], [], 'no warnings');
});
