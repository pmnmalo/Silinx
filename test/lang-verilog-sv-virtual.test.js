// Verilog conformance: SystemVerilog's virtual interfaces (#8836, #8664 phase 6; IEEE 1800-2017 25.9): a virtual
// interface in a module, a class's property, a function's argument; assigned an interface's instance, a modport of it
// or another virtual interface; its signals read, written (= and <=) and waited on (@(posedge vif.clk), wait, an
// always); == and != with another or null; a parameterized interface's; their errors. The reference: the cycles and
// values counted by hand from the stimulus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { hdlCheck } from '../core/hdl-check.js';
import { frontEnd } from './diff-synth.js';
import { toVerilog } from '../core/synth-verilog.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (virtual interfaces are loaded with the interfaces and the classes, as the app's compiles await them)

// a test bench's printed lines and its log's other entries; Check Syntax's diagnostics (none expected) checked
function run(text) {
  const r = sim({ 't.sv': text }, 'tb', { allowErrors: true });
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.sim.log.map(e => (e.kind === 'print' ? e.text : `${e.kind}: ${e.text}`));
}
const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);

const DRIVER = `interface bus_if (input logic clk);
  logic [7:0] data;
  logic valid;
  modport mon (input clk, data, valid);
endinterface
class Driver;
  virtual bus_if vif;
  function new(virtual bus_if v); vif = v; endfunction
  task send(bit [7:0] d);
    @(posedge vif.clk);
    vif.data <= d; vif.valid <= 1;
    @(posedge vif.clk);
    vif.valid <= 0;
  endtask
endclass
class Monitor;
  virtual bus_if.mon vif;
  function new(virtual bus_if.mon v); vif = v; endfunction
  task run;
    forever begin
      @(posedge vif.clk);
      if (vif.valid) $display("%0t got %0d", $time, vif.data);
    end
  endtask
endclass
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  bus_if bus (clk);
  virtual bus_if v2;
  Driver d; Monitor m;
  initial begin
    $display("null %0d", v2 == null);
    v2 = bus;
    $display("same %0d", v2 == bus);
    d = new(bus); m = new(bus.mon);
    fork m.run; join_none
    d.send(42); d.send(7);
    wait (bus.valid == 0);
    #20 $finish;
  end
endmodule
`;
test('a driver and a monitor class reach the design through virtual interfaces (a modport\'s too)', () => {
  // (send(42): data and valid written at the edge at 5 ns, seen by the monitor at the next, 15 ns; send(7): at 25, 35)
  assert.deepEqual(run(DRIVER).slice(0, 4), ['null 1', 'same 1', '15 got 42', '35 got 7']);
});

const PARAM = `interface w_if #(parameter W = 4) (input logic clk);
  logic [W-1:0] d;
endinterface
module tb;
  logic clk = 0;
  always #5 clk = ~clk;
  w_if #(.W(8)) big (clk);
  virtual w_if #(8) v = big;
  int n = 0;
  always @(posedge v.clk) n++;
  initial begin

    v.d = 8'hA5;
    $display("%h %0d", big.d, $bits(v.d));
    #31 $display("n %0d", n);
    $finish;
  end
endmodule
`;
test('a parameterized interface\'s virtual interface, given at its declaration; an always waits on its clock', () => {
  // (W = 8: d's 8 bits; the edges at 5, 15 and 25 ns before 31)
  assert.deepEqual(run(PARAM).slice(0, 2), ['a5 8', 'n 3']);
});

test('a virtual interface through a function\'s argument, a class\'s property; == and != with null and another', () => {
  const text = `interface bus_if (input logic clk);
  logic [7:0] data;
endinterface
class C;
  virtual bus_if vif;
  function void set(virtual bus_if v); vif = v; endfunction
  function bit [7:0] get; return vif.data; endfunction
endclass
module tb;
  logic clk = 0;
  bus_if a (clk), b (clk);
  virtual bus_if v1, v2;
  C c = new;
  initial begin
    a.data = 5; b.data = 9;
    v1 = a; v2 = b;
    c.set(v2);
    $display("%0d %0d %0d %0d %0d", c.get(), v1 == v2, v1 != v2, c.vif == b, v1 != null);
    v2 = v1; v2.data <= 6;
    #1 $display("%0d %0d %0d", a.data, v2 == a, c.vif.data);
  end
endmodule
`;
  assert.deepEqual(run(text), ['9 0 1 1 1', '6 1 9']);
});

test('a null virtual interface\'s signal: an error when it runs (read, written, waited on)', () => {
  const tb = (stmt) => `interface bus_if (input logic clk);\n  logic d;\nendinterface\nmodule tb;\n  virtual bus_if v;\n  initial ${stmt};\nendmodule\n`;
  const out = stmt => sim({ 't.sv': tb(stmt) }, 'tb', { allowErrors: true }).sim.log.filter(e => e.kind === 'error').map(e => e.text);
  assert.deepEqual(out('$display(v.d)'), ["null virtual interface: its signal 'd' read (in tb/initial_6)"]);
  assert.deepEqual(out('v.d = 1'), ["null virtual interface: its signal 'd' written (in tb/initial_6)"]);
  assert.deepEqual(out('@(posedge v.clk)'), ["null virtual interface: its signal 'clk' waited on (in tb/initial_6)"]);
});

test('virtual interfaces\' errors', () => {
  const IF = 'interface bus_if (input logic clk);\n  logic [7:0] data;\n  logic valid;\n  modport tx (output data);\nendinterface\ninterface other_if;\n  logic a;\nendinterface\n';
  const e = body => errs(IF + body).map(m => m.replace(/^(\w+) (\d+)/, (_, s, l) => `${s} ${l - 8}`));
  assert.deepEqual(e('module tb;\n  virtual foo v;\nendmodule\n'), ["error 2: 'foo' is not an interface: a virtual interface names one (interface foo … endinterface)"]);
  assert.deepEqual(e('module tb;\n  virtual bus_if.nope v;\nendmodule\n'), ["error 2: 'nope' is not a modport of interface bus_if"]);
  assert.deepEqual(e('module tb;\n  logic clk;\n  other_if o ();\n  virtual bus_if v;\n  initial v = o;\nendmodule\n'), ['error 5: a virtual interface bus_if takes an instance of interface bus_if, not of interface other_if']);
  assert.deepEqual(e('module tb;\n  virtual bus_if v;\n  initial v = 3;\nendmodule\n'), ['error 3: a virtual interface bus_if takes an instance of interface bus_if, another virtual interface of it or null, not a value']);
  assert.deepEqual(e('module tb;\n  logic clk;\n  bus_if b (clk);\n  virtual bus_if v;\n  initial v = b.tx;\nendmodule\n'), ["error 5: a virtual interface bus_if takes an instance with signal 'clk': 'b.tx' has none"]);
  assert.deepEqual(e('module tb;\n  virtual bus_if v;\n  initial $display(v.nope);\nendmodule\n'), ["error 3: 'nope' is not a signal of interface bus_if"]);
  assert.deepEqual(e('module tb;\n  virtual bus_if.tx v;\n  initial $display(v.valid);\nendmodule\n'), ["error 3: 'valid' is not a signal of modport tx of interface bus_if"]);
  assert.deepEqual(e('class C; endclass\nmodule tb;\n  virtual bus_if v;\n  C c;\n  initial $display(v == c);\nendmodule\n'), ['error 5: a virtual interface is compared with another virtual interface or null, not with a class handle']);
});

test('synthesis refuses a virtual interface; Check Syntax warns of one in a .v file', () => {
  const text = 'interface bus_if (input logic clk);\n  logic d;\nendinterface\nmodule q(input clk, output y);\n  bus_if b (clk);\n  virtual bus_if v;\n  assign y = b.d;\nendmodule\n';
  const { design } = frontEnd([{ path: 'q.sv', lang: 'verilog', text }], 'q');
  assert.throws(() => toVerilog(design), /virtual interface 'v' cannot be synthesized: it belongs to a test bench/);
  assert.deepEqual(hdlCheck({ path: 'q.v', sources: [{ path: 'q.v', text }] }).diags.filter(d => d.message.startsWith('SystemVerilog')).map(d => `${d.line}: ${d.message}`),
    // (the instance's signals, flattened, logic too)
    ["1: SystemVerilog construct 'interface' in a Verilog file: rename it .sv", "5: SystemVerilog construct 'logic' in a Verilog file: rename it .sv", "6: SystemVerilog construct 'virtual interface' in a Verilog file: rename it .sv"]);
});
