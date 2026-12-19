// Silinx - SystemVerilog for Accellera's UVM library (#8665 part 3c), what uvm_pkg's elaboration needs next: a package's
// classes declared later by typedef class, used by its functions, static initializers, an extends and a typedef of a
// specialization; an enumeration's methods and $cast to an enumeration; break and continue; associative arrays indexed
// by a class handle or a process; $bits and $typename of a type; a property's initializer that reads this or calls a
// method; a class's localparam; a localparam string kept as text (#9052); a function calling an impure one not folded
// (#9055); a library's $cast between unrelated classes failing when it runs. The references: the values worked out by
// hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
import { simulate } from '../core/compile.js';
import { hdlCheck } from '../core/hdl-check.js';
import { loadInterfaces } from '../packages/silinx-hdl/src/verilog/sv-interfaces-lazy.js';

await loadInterfaces();   // (classes are loaded with the interfaces' flattening, as the app's compiles await it)

// a SystemVerilog test bench's printed lines, no warnings nor diagnostics
function run(text) {
  const r = sim({ 't.sv': text });
  assert.deepEqual(r.sim.log.filter(e => e.kind === 'warning').map(e => e.text), [], 'no warnings');
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), [], 'no diagnostics');
  return r.out;
}
const errs = r => r.errors.filter(e => e.severity === 'error').map(e => `${e.line}: ${e.message}`);

test('#8665 a package\'s classes declared later by typedef class: its functions, a static initializer, extends, a typedef of a specialization', () => {
  // (uvm_globals.svh's functions call uvm_root's and uvm_report_object's methods, declared later; a class's static
  // initializer runs them before time 0, once the package is read)
  assert.deepEqual(run(`package q;
  typedef class rep;
  typedef class ibox;
  typedef class base_l;
  string log[$];
  function rep get_rep(); return rep::inst(); endfunction
  function void note(string s); rep r; r = get_rep(); r.say(s); endfunction
  function int peek(ibox b); return b.v; endfunction
  class user; static bit done = init(); static function bit init(); note("user"); return 1; endfunction endclass
  class late extends base_l; int y = 4; endclass
  class box #(type T = int); T v; endclass
  typedef box #(int) ibox;
  class base_l; int z = 3; endclass
  class rep;
    static rep me; string tag = "r";
    static function rep inst(); if (me == null) me = new; return me; endfunction
    function void say(string s); log.push_back({tag, ":", s}); endfunction
  endclass
endpackage
module tb;
  import q::*;
  initial begin
    ibox b; late l; b = new; l = new; b.v = 7; note("tb");
    $display("%0d %0d %0d %0d", peek(b), user::done, l.z, l.y);
    foreach (log[i]) $display(log[i]);
  end
endmodule
`), ['7 1 3 4', 'r:user', 'r:tb']);
});

test('#8665 an enumeration\'s methods: first, last, num, name, next(N), prev(N), wrapping; of a property', () => {
  assert.deepEqual(run(`module tb;
  typedef enum {R, G = 5, B} c_t;
  typedef enum bit [1:0] {LO, HI} l_t;
  class k; c_t c; endclass
  initial begin c_t c; l_t l; k o; o = new; o.c = B; c = G;
    $display("%s %0d %0d %0d %0d %s", c.name(), c.next(), c.prev(), c.first(), c.last(), c.next().name());
    $display("%0d %s %s %0d %s", c.num(), o.c.name(), o.c.next(2).name(), l.next(), l.name());
    c = c_t'(3); $display("[%s] %0d", c.name(), c.next());
    c = c.first(); do begin $write("%s ", c.name()); c = c.next(); end while (c != c.first()); $display("");
  end
endmodule
`), ['G 6 0 0 6 B', '3 B G 1 LO', '[] 0', 'R G B ']);
});

test('#8665 $cast to an enumeration: 1 and the value when it is one of its names\', else 0; the statement\'s failure an error', () => {
  assert.deepEqual(run(`module tb;
  typedef enum {LOW = 100, MED = 200, HIGH = 300} v_t;
  initial begin v_t v; int i; i = 200; $display("%0d %s", $cast(v, i), v.name()); i = 7; $display("%0d %s", $cast(v, i), v.name()); $cast(v, 300); $display("%s", v.name()); end
endmodule
`), ['1 MED', '0 MED', 'HIGH']);
  const r = simulate([{ path: 't.sv', text: 'module tb; typedef enum {A = 1, B = 2} e_t; initial begin e_t e; $cast(e, 5); end endmodule\n' }], 'tb', { until: 1e9 });
  assert.deepEqual(r.sim.log.map(e => `${e.kind} ${e.text}`), ["error $cast failed: the value 5 is not one of the enumeration's (in tb/initial_1)", 'note simulation finished ($error) at 0 ns']);
});

test('#8665 break and continue in every loop, nested loops; a Verilog file\'s warnings', () => {
  const body = `  int q[$] = '{1, 2, 3, 4, 5, 6};
  initial begin
    int s = 0, t = 0, k = 0;
    for (int i = 0; i < 10; i++) begin if (i == 4) break; if (i == 1) continue; s += i; end
    foreach (q[j]) begin if (q[j] % 2) continue; t += q[j]; if (q[j] == 4) break; end
    while (1) begin k++; if (k > 6) break; end
    repeat (5) begin k++; continue; k = 100; end
    do begin k++; if (k == 14) break; end while (k < 20);
    for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) begin if (b == 1) break; s += 10; end
    $display("%0d %0d %0d", s, t, k);
  end
`;
  // (s: 0 + 2 + 3, then 3 × 10; t: 2 + 4; k: 7, + 5, then 14)
  assert.deepEqual(run(`module tb;\n${body}endmodule\n`), ['35 6 14']);
  const v = 'module tb;\n  integer i, n;\n  initial begin n = 0; for (i = 0; i < 9; i = i + 1) begin if (i == 2) continue; if (i == 5) break; n = n + i; end $display("%0d", n); end\nendmodule\n';
  assert.deepEqual(hdlCheck({ path: 't.v', sources: [{ path: 't.v', text: v }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`), [
    "warning 3: SystemVerilog construct 'continue' in a Verilog file: rename it .sv",
    "warning 3: SystemVerilog construct 'break' in a Verilog file: rename it .sv",
  ]);
});

test('#8665 an associative array indexed by a class handle or a process: a property\'s, a variable\'s; foreach, first, num, exists', () => {
  assert.deepEqual(run(`module tb;
  class node; bit succ[node]; int m[string]; int id; function new(int i); id = i; endfunction endclass
  class holder; bit succ[node]; endclass
  class fifo; protected bit pend[process]; task t(); pend[process::self()] = 1; endtask function int n(); return pend.num(); endfunction endclass
  initial begin
    node a, b, c, k; int n = 0, s = 0; bit succ[node]; int m[node]; holder h; fifo f;
    a = new(1); b = new(2); c = new(3);
    a.succ[b] = 1; a.succ[c] = 1; a.m["x"] = 4; a.m["y"] = 5;
    foreach (a.succ[x]) n += x.id;
    foreach (a.m[x]) s += a.m[x];
    $display("%0d %0d", n, s);
    succ[c] = 1; succ[b] = 1; m[b] = 7; n = 0;
    foreach (succ[x]) n = 10 * n + x.id;   // (in the order the objects were made)
    h = new; h.succ[c] = 1;
    if (h.succ.first(k)) n += 100 * k.id;
    $display("%0d %0d %0d %0d", n, succ.num(), m[b], succ.exists(a));
    f = new; fork f.t(); f.t(); join
    $display("%0d", f.n());
  end
endmodule
`), ['5 9', '323 2 7 0', '2']);
});

test('#8665 $bits and $typename of a type or a value', () => {
  assert.deepEqual(run(`module tb;
  class c #(type T = int); endclass
  class d; endclass
  initial begin
    integer g; int h; bit [3:0] b; logic signed [7:0] l; string s; c #(int) ci; d dd;
    $display("%0d %0d %0d %0d %0d", $bits(byte), $bits(int), $bits(longint), $bits(logic [5:0]), $bits(b));
    $display("%s|%s|%s|%s|%s|%s|%s", $typename(logic [3:0]), $typename(bit signed [7:0]), $typename(logic), $typename(byte), $typename(g), $typename(h), $typename(shortint));
    $display("%s|%s|%s|%s|%s", $typename(b), $typename(l), $typename(s), $typename(ci), $typename(dd));
  end
endmodule
`), ['8 32 64 6 4', 'logic [3:0]|bit signed [7:0]|logic|byte|integer|int|shortint', 'bit [3:0]|logic signed [7:0]|string|c#(int)|d']);
});

test('#8665 a property\'s initializer reads the properties before it and calls a method, this the object being made', () => {
  assert.deepEqual(run(`module tb;
  class helper; string owner; function new(string o); owner = o; endfunction endclass
  class base; int a = 3; int b = a * 2; function int twice(int x); return 2 * x; endfunction endclass
  class comp extends base;
    string nm = "c1";
    int c = twice(b) + a;
    helper h = new(nm);
    function new(); a = 100; endfunction
  endclass
  initial begin comp o; o = new; $display("%0d %0d %0d %s", o.a, o.b, o.c, o.h.owner); end
endmodule
`), ['100 6 15 c1']);
});

test('#8665 #9052 a class\'s localparam and parameter: constants of its scope, C::P outside; a localparam string kept as text', () => {
  assert.deepEqual(run(`module tb #(parameter string Q = "hey");
  localparam string P = "+V=", R = {P, "x"};
  class c; localparam string S = "+W="; parameter int N = 3; static function string f(); return $sformatf("%s%0d", S, N); endfunction endclass
  class w #(int W = 4); localparam int M = W * 2; bit [M-1:0] v; function int f(); return $bits(v); endfunction endclass
  initial begin
    w #(3) o; o = new;
    $display("%s|%0d|%s|%s|%s", P, P.len(), R, Q, c::f());
    $display("%0d %0d %0d", o.f(), w#(5)::M, c::N);
  end
endmodule
`), ['+V=|3|+V=x|hey|+W=3', '6 10 3']);
});

test('#9055 a function calling an impure one is impure: run each time it is called, not folded', () => {
  assert.deepEqual(run(`module tb;
  class ctr; static int n; static function int bump(); n++; return n; endfunction endclass
  function int via(); return ctr::bump(); endfunction
  function int shout(int x); $display("x %0d", x); return x; endfunction
  function int twice(int x); return shout(x) * 2; endfunction
  initial begin int a; a = via(); a = via(); $display("%0d %0d", ctr::n, twice(4)); end
endmodule
`), ['x 4', '2 8']);
});

test('#8665 a library\'s $cast between classes neither derives from: failing when it runs; a design\'s an error', () => {
  const LIB = `package cp;
  class a; int x = 1; endclass
  class b; int y = 2; endclass
  function int conv(a h); b g; if ($cast(g, h)) return g.y; return -1; endfunction
  function void must(a h); b g; $cast(g, h); endfunction
endpackage
`;
  const tb = 'module tb; import cp::*; a h; initial begin h = new; $display("%0d", conv(h)); must(h); end endmodule\n';
  const r = simulate([{ path: 'cp.sv', text: LIB, role: 'library' }, { path: 'tb.sv', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual(errs(r), []);
  assert.deepEqual(r.sim.log.map(e => `${e.kind} ${e.text}`), ['print -1', "error $cast failed: an object of class 'a' is not a 'b' (in tb/initial_1)", 'note simulation finished ($error) at 0 ns']);
  const d = simulate([{ path: 'cp.sv', text: LIB }, { path: 'tb.sv', text: tb }], 'tb', { until: 0 });
  assert.deepEqual(errs(d), ["4: $cast of a handle of class 'a' to class 'b': neither derives from the other", "5: $cast of a handle of class 'a' to class 'b': neither derives from the other"]);
});

test('#8665 calls nested past 16 levels: their bodies bound from the top; a class\'s methods 50 deep, a constant through them', () => {
  // (UVM's calls nest 51 levels deep; a function waiting to be bound, and its callers meanwhile, never folded)
  const N = 50;
  const ms = Array.from({ length: N }, (_, i) => `    static function int f${i}(int x); return ${i < N - 1 ? `f${i + 1}(x) + 1` : 'x'}; endfunction`).join('\n');
  assert.deepEqual(run(`module tb;
  class deep;
${ms}
    static int k = f0(2);
  endclass
  int r;
  initial begin r = deep::f0(1); $display("%0d %0d", r, deep::k); end
endmodule
`), [`${N} ${N + 1}`]);
});
