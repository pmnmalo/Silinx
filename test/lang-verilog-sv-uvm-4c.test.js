// Silinx - SystemVerilog for Accellera's UVM library (#8665 part 4c, #9087): what its factory's overrides and its field
// macros' print, compare and copy need. A ?: between two structs with a string or a class member (#9100); a string
// literal given to a byte argument of a call that is a statement (#9101); c ? "literal" : s, s a string (#9102); === and
// !== between two unpacked arrays or queues (#9103); a keyword type as a class's type parameter, C #(real) (#9106). The
// references: the values worked out by hand.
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

test('#9100 c ? a : b between two structs with a class and a string member: the one chosen, as it is', () => {
  assert.deepEqual(run(`package p;
  class obj; endclass
  typedef struct { obj m_type; string m_type_name; } pair_t;
  class ovr; pair_t orig, ovrd; function new(); orig.m_type_name = "a"; ovrd.m_type_name = "b"; ovrd.m_type = new; endfunction endclass
  function automatic string pick(ovr o, bit w); pair_t m = w ? o.orig : o.ovrd; return $sformatf("%s %0d", m.m_type_name, m.m_type == null); endfunction
endpackage
module tb; import p::*; initial begin automatic ovr o = new; $display("%s, %s", pick(o, 1), pick(o, 0)); end endmodule
`), ['a 1, b 0']);
});

test('#9101 a string literal for a byte argument of a call that is a statement: the vector of its characters', () => {
  assert.deepEqual(run(`class pr;
  function void a(int r = 0, byte sep = "."); $display("%0d %0d %0d", sep, sep + 0, sep == 46); endfunction
  task t(byte sep); $display("%0d", sep); endtask
endclass
function automatic void d(byte sep); $display("%0d", sep); endfunction
module tb; initial begin automatic pr q = new; q.a(1, "."); q.a(); q.t("-"); d("A"); end endmodule
`), ['46 46 1', '46 46 1', '45', '65']);
});

test('#9102 c ? "literal" : s, s a string: a string, its value the one chosen', () => {
  assert.deepEqual(run(`class e; string m; function void set(string v); m = v; endfunction endclass
module tb; initial begin
  automatic string v = "hello", w = ""; automatic string r = v == "" ? "\\"\\"" : v; automatic e x = new;
  x.set(w == "" ? "\\"\\"" : w);
  r = v != "" ? "ab" : v;
  $display("[%s] [%s] [%s] %0d", r, w != "" ? w : "none", x.m, r.len());
end endmodule
`), ['[ab] [none] [""] 2']);
});

test('#9103 === and !== between unpacked arrays and queues: each element\'s, x and z bits as they are', () => {
  assert.deepEqual(run(`module tb; initial begin
  automatic int q[$] = '{1, 2}, r[$] = '{1, 2};
  automatic logic [3:0] u[2] = '{4'b1x00, 4'd2}, w[2] = '{4'b1x00, 4'd2};
  $display("%0d %0d %0d", q !== r, q === r, u === w);
  r.push_back(3); w[1] = 3;
  $display("%0d %0d %0d %0d", q !== r, q === r, q != r, u !== w);
end endmodule
`), ['0 1 1', '1 0 1 1']);
});

test('#9106 a keyword type as a class\'s type parameter: C #(real), C #(logic [7:0]), C #(integer), C #(time)', () => {
  assert.deepEqual(run(`package p; class r #(type T = int); T v; endclass
typedef r#(logic [7:0]) rl; endpackage
module tb; import p::*;
  initial begin
    automatic r#(real) a = new; automatic rl b = new; automatic r#(integer) c = new; automatic r#(time) t = new;
    begin r#(reg [3:0]) d; d = new; d.v = 4'hf; a.v = 2.5; b.v = 8'hx5; c.v = -3; t.v = 64'd9; $display("%f %h %0d %0d %h %0d", a.v, b.v, c.v, t.v, d.v, $bits(b.v)); end
  end
endmodule
`), ['2.500000 x5 -3 9 f 8']);
});
