// Silinx - SystemVerilog for Accellera's UVM library (#8665 part 3b), what uvm_pkg's elaboration needs: a class's static
// property initialized by a function call (UVM's factory registration, static bit m__initialized = __deferred_init()),
// run before time 0 for the specializations used and not for one only checked; p::x and p::t inside package p itself
// (uvm_pkg::UVM_FATAL in UVM's macros); T::f() through a type parameter; a class's extern method's body automatic; a
// library's parameterized classes not checked in their defaults' specialization, nor its non-integral rand properties
// until randomize() is called; and the read/write analysis of a deep call graph, each function walked once. The
// references: the values worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { simulate } from '../core/compile.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (classes are loaded with the interfaces' flattening, as the app's compiles await it)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}

test('#8665 a static property initialized by a call: run before time 0, for the specializations used', () => {
  assert.deepEqual(run(`package p;
  string reg_q[$];
  class registry #(type T = int, string N = "x");
    static function bit init(); reg_q.push_back(N); return 1; endfunction
    local static bit m_done = init();
    static int k = 4;
    static function int get_k(); return k; endfunction
  endclass
  class a; typedef registry #(a, "a") type_id; endclass
  class b; typedef registry #(b, "b") type_id; static int z = type_id::get_k() + 1; endclass
endpackage
module tb;
  import p::*;
  initial begin
    $display("%0d %0d %0d", reg_q.size(), b::z, registry #(int, "q")::k);
    foreach (reg_q[i]) $display(reg_q[i]);   // (not "x": registry's defaults are only checked)
  end
endmodule
`).sort(), ['3 5 4', 'a', 'b', 'q'].sort());
});

test('#8665 a package\'s and a module\'s variable initialized by a call, before time 0', () => {
  assert.deepEqual(run(`package p;
  int q[$];
  function int f(int a); q.push_back(a); return a + 1; endfunction
  int y = f(5);
endpackage
module tb;
  import p::*;
  function int g(); return 7; endfunction
  int x = g();
  initial $display("%0d %0d %0d", x, y, q.size());
endmodule
`), ['7 6 1']);
});

test('#8665 a static handle made at the first call, through a specialization of a parameterized base', () => {
  assert.deepEqual(run(`module tb;
  class obj; endclass
  typedef class dflt;
  virtual class imp_t #(type T = obj) extends obj;
    local static imp_t #(T) m_imp;
    static function imp_t #(T) get_imp();
      if (m_imp == null) begin dflt #(T) d = new; m_imp = d; end
      return m_imp;
    endfunction
    pure virtual function int get_by_name(string name);
  endclass
  class dflt #(type T = obj) extends imp_t #(T);
    virtual function int get_by_name(string name); return name.len(); endfunction
  endclass
  class db #(type T = int);
    static function int get_by_name(string name);
      imp_t #(T) imp;
      imp = imp_t #(T)::get_imp();
      return imp.get_by_name(name);
    endfunction
  endclass
  initial $display("%0d %0d", db #(int)::get_by_name("abc"), db #(string)::get_by_name("hello"));
endmodule
`), ['3 5']);
});

test('#8665 p::x and p::t inside package p: a type, an enum\'s value, a queue\'s method', () => {
  assert.deepEqual(run(`package p;
  typedef enum {A, B, C} e_t;
  typedef class w;
  w q[$];
  class w; int v = 3; endclass
  class k;
    function int f(); p::w x = new; return p::C + p::B + x.v; endfunction
    static function bit add(); w x = new; p::q.push_back(x); return 1; endfunction
    static bit done = add();
  endclass
endpackage
module tb; import p::*; k o; initial begin o = new; $display("%0d %0d", o.f(), q.size()); end endmodule
`), ['6 1']);
});

test('#8665 T::f() through a type parameter, and through a typedef of it', () => {
  assert.deepEqual(run(`module tb;
  class reg_t;
    static reg_t me;
    static function reg_t get(); if (me == null) me = new; return me; endfunction
    function int id(); return 7; endfunction
  endclass
  class common #(type Treg = reg_t);
    typedef Treg this_t;
    static function int f(); Treg r = Treg::get(); return r.id(); endfunction
    static function int g(); return this_t::get().id(); endfunction
  endclass
  initial $display("%0d %0d", common #(reg_t)::f(), common #(reg_t)::g());
endmodule
`), ['7 7']);
});

test('#8665 an extern method\'s body is automatic: its variable initialized at each call', () => {
  assert.deepEqual(run(`package p;
  class c; extern function int f(int k); endclass
  function int c::f(int k); int x = k + 1; return x; endfunction
endpackage
module tb; import p::*; c o; initial begin o = new; $display("%0d %0d", o.f(1), o.f(5)); end endmodule
`), ['2 6']);
  // (a package's function is static: its variable's initializer must be constant, as before)
  assert.deepEqual(diags({ 't.sv': `package p;
  class a; int v = 3; endclass
  function int f(); p::a x = new; return x.v; endfunction
endpackage
module tb; import p::*; initial $display("%0d", f()); endmodule
` }).map(d => `${d.severity} ${d.line}: ${d.message}`), ["error 3: 'x': a static variable of a block or a subprogram is initialized once, before time 0: its initializer must be constant; declare it automatic to initialize it at each entry (IEEE 1800-2017 6.21)"]);
});

const LIB = `package lp;
  class reg_t; static function reg_t get(); reg_t r = new; return r; endfunction function int id(); return 9; endfunction endclass
  class common #(type T = int);
    static function int f(); T r = T::get(); return r.id(); endfunction
  endclass
  class item; rand int vals[4]; int n = 2; endclass
endpackage
`;
const errs = r => r.errors.filter(e => e.severity === 'error').map(e => `${e.line}: ${e.message}`);   // (the elaboration's too)

test('#8665 a library\'s parameterized class: not checked in its defaults\' specialization; a design\'s is', () => {
  const tb = `module tb; import lp::*; item it; initial begin it = new; $display("%0d %0d", common #(reg_t)::f(), it.n); end endmodule\n`;
  const r = simulate([{ path: 'lp.sv', text: LIB, role: 'library' }, { path: 'tb.sv', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual(errs(r), []);
  assert.deepEqual(r.sim.log.map(e => `${e.kind} ${e.text}`), ['print 9 2']);
  // (the same package as a design's: common #(int)'s T::get() and r.id(), and item's rand array, said as before)
  const d = simulate([{ path: 'lp.sv', text: LIB }, { path: 'tb.sv', text: tb }], 'tb', { until: 0 });
  assert.deepEqual(errs(d).map(e => e.replace(/^\d+: /, '')).sort(), [
    "function 'T::get' is not declared",
    "'id' selected from an expression that is not a record",
    "rand property 'vals' of class 'item': only an integral one (bit, logic, int…) is randomized",
  ].sort());
});

test('#8665 a library\'s non-integral rand property: refused when its class\'s randomize() is called', () => {
  const tb = `module tb; import lp::*; item it; initial begin it = new; void'(it.randomize()); end endmodule\n`;
  const r = simulate([{ path: 'lp.sv', text: LIB, role: 'library' }, { path: 'tb.sv', text: tb }], 'tb', { until: 0 });
  assert.deepEqual(errs(r), ["1: rand property 'vals' of class 'item': only an integral one (bit, logic, int…) is randomized"]);
});

test('#8665 the reads and writes of a deep call graph: each task and function walked once, mutual recursion', () => {
  // (t0 calls t1 twice, t1 t2…: 2^22 paths, which the analysis walked each time, seconds, 2^26 minutes; run, a >= 0)
  const N = 22;
  const ts = Array.from({ length: N }, (_, i) => i === N - 1
    ? `  task t${i}(input int a); z = a + s; endtask`
    : `  task t${i}(input int a); if (a < 0) begin t${i + 1}(a); t${i + 1}(a + 1); end else y = a + ${i}; endtask`).reverse().join('\n');
  const t0 = Date.now();
  const out = run(`module tb;
  int s = 1, y, z, w;
${ts}
  function automatic int even(int n); return n == 0 ? 1 : odd(n - 1); endfunction
  function automatic int odd(int n); return n == 0 ? s - 1 : even(n - 1); endfunction
  always @(*) t0(s);
  always @(*) w = even(4) + even(3);   // (s through odd: w follows s)
  initial begin #1 $display("%0d %0d", y, w); s = 2; #1 $display("%0d %0d", y, w); end
endmodule
`);
  assert.deepEqual(out, ['1 1', '2 2']);   // (even(4) = 1, even(3) = odd(0) = s - 1)
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
});
