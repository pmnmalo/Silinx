// Silinx - SystemVerilog for Accellera's UVM library (#8665 part 4a, #9087), what a UVM test bench of its own needs, as
// a course writes it (its package importing uvm_pkg, its interface given through uvm_config_db): a package's class
// extending another package's (#9088); a virtual interface as a class's type parameter (#9089), the same
// specialization through another class's type parameter (#9092); an interface port connected by its position (#9090);
// a string with an interface instance's name (#9091); a static variable of an automatic subprogram (#9093); a
// process's kill() from a function (#9094). The references: the values worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (classes are loaded with the interfaces' flattening, as the app's compiles await it)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const errs = text => diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`);

test('#9088 a package\'s class extends a class the package imports from another package, whatever their order', () => {
  const p1 = 'package p1; class base; function int f(); return 1; endfunction endclass endpackage\n';
  const p2 = 'package p2; import p1::*; class der extends base; function int g(); return f() + 1; endfunction endclass endpackage\n';
  const tb = 'module tb; import p2::*; initial begin automatic der d = new; $display("%0d %0d", d.f(), d.g()); end endmodule\n';
  assert.deepEqual(run(p1 + p2 + tb), ['1 2']);
  assert.deepEqual(run(p2 + p1 + tb), ['1 2']);
  // (p1::base by its package's name too)
  assert.deepEqual(run(p1 + 'package p3; class der extends p1::base; endclass endpackage\nmodule tb; import p3::*; initial begin automatic der d = new; $display("%0d", d.f()); end endmodule\n'), ['1']);
});

test('#9088 a package no module uses: its errors still said', () => {
  assert.deepEqual(errs('package bad; localparam int X = nosuch; endpackage\nmodule tb; initial $display("hi"); endmodule\n'), ["error 1: 'nosuch' is not declared"]);
});

test('#9089 #9092 a virtual interface as a class\'s type parameter: C #(virtual bus_if), the same specialization through another class\'s T', () => {
  assert.deepEqual(run(`interface bus_if(input logic clk); logic [7:0] a; endinterface
class cfg #(type T = int);
  static T v; static int n;
  static function void set(T x); v = x; n++; endfunction
  static function bit get(output T x); x = v; return n != 0; endfunction
endclass
class user #(type T = int); static function int count(); return cfg#(T)::n; endfunction endclass
module tb;
  logic clk = 0;
  bus_if bi(clk);
  initial begin
    virtual bus_if w;
    cfg#(virtual bus_if)::set(bi);
    if (cfg#(virtual bus_if)::get(w)) w.a = 5;
    #1 $display("%0d %0d %0d", bi.a, user#(virtual bus_if)::count(), cfg#(int)::n);
  end
endmodule
`), ['5 1 0']);
});

test('#9090 an interface port connected by its position, alone, with others, through a modport', () => {
  assert.deepEqual(run(`interface bus_if(input logic clk); logic [7:0] a, s; modport dut(input clk, a, output s); endinterface
module add1(bus_if b); always @(posedge b.clk) b.s <= b.a + 1; endmodule
module add2(input logic [7:0] k, bus_if.dut b, output logic [7:0] o); always @(posedge b.clk) begin b.s <= b.a + k; o <= b.a; end endmodule
module tb;
  logic clk = 0; always #5 clk = ~clk;
  logic [7:0] o;
  bus_if b1(clk), b2(clk);
  add1 u1(b1);
  add2 u2(8'd3, b2.dut, o);
  initial begin b1.a = 4; b2.a = 6; #12 $display("%0d %0d %0d", b1.s, b2.s, o); $finish; end
endmodule
`), ['5 9 6']);
});

test('#9090 an interface port connected by its position to what is not that interface\'s: said', () => {
  const two = 'interface bus_if(input logic clk); logic a; endinterface\ninterface other_if(input logic clk); logic a; endinterface\n';
  assert.deepEqual(errs(`${two}module m(bus_if b); endmodule
module tb; logic clk = 0; other_if o(clk); logic x; m u1(o); m u2(x); endmodule
`), [
    "error 4: module m: its port 'b' is interface bus_if's, 'o' interface other_if's",
    "error 4: module m: its port 'b' (interface bus_if) connected to 'x': connect it to an interface of bus_if",
  ]);
});

test('#9091 a string with an interface instance\'s name is a string', () => {
  assert.deepEqual(run(`interface bus_if(input logic clk); logic [7:0] a; endinterface
module tb; logic clk = 0; bus_if vif(clk); initial begin vif.a = 3; $display("vif %0d", vif.a); end endmodule
`), ['vif 3']);
});

test('#9093 a static variable of a class\'s method and of an automatic function: kept from one call to the next', () => {
  assert.deepEqual(run(`class obj; int id; function new(int i); id = i; endfunction endclass
class reg_a; static function obj get(); static obj m; static int n; n++; if (m == null) m = new(n); return m; endfunction endclass
class reg_p #(type T = int); static function obj get(); static obj m; if (m == null) m = new($bits(T)); return m; endfunction endclass
class wrap #(type T = int); typedef reg_p #(wrap #(T)) type_id; static function obj get_type(); return type_id::get(); endfunction endclass
module tb;
  function automatic int count(); static int c = 10; int a = 0; c++; a++; return c * 10 + a; endfunction
  obj x, y;
  initial begin
    x = reg_a::get(); y = reg_a::get(); $display("%0d %0d", x == y, x.id);
    x = reg_p#(byte)::get(); y = reg_p#(byte)::get(); $display("%0d %0d", x == y, x.id);
    x = wrap#(int)::get_type(); y = wrap#(int)::get_type(); $display("%0d", x == y);
    y = wrap#(byte)::get_type(); $display("%0d", x == y);
    $display("%0d %0d", count(), count());
  end
endmodule
`), ['1 1', '1 8', '1', '0', '111 121']);
});

test('#9093 <= to a static variable, a class\'s or a task\'s: written in the NBA region', () => {
  assert.deepEqual(run(`class C; static int n; endclass
module tb;
  task automatic bump(output int a, output int b, output int c); static int k; k <= 7; a = k; #0 b = k; #1 c = k; endtask
  // (#0: the inactive region, before the NBA region's writes: the old value still; #1 the new one)
  initial begin int a, b, c; C::n <= 5; $display("%0d", C::n); #0 $display("%0d", C::n); #1 $display("%0d", C::n); bump(a, b, c); $display("%0d %0d %0d", a, b, c); end
endmodule
`), ['0', '0', '5', '0 0 7']);
});

test('#9094 a process\'s kill() of another thread, from a function', () => {
  assert.deepEqual(run(`module tb;
  process p;
  function void stop(); p.kill(); endfunction
  initial begin
    fork begin p = process::self(); #100 $display("not killed"); end join_none
    #1 stop();
    #200 $display("%0d", p.status());
  end
endmodule
`), ['4']);
});
