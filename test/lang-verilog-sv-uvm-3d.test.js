// Silinx - SystemVerilog for Accellera's UVM library (#8665 part 3d), what uvm_pkg's simulation needs to run a test:
// $sscanf; the plusargs (none given); foreach over several indexes and through a path; a string's foreach and a
// replication of a count set as it runs; a package's class calling a module class's overrides (#9056); a class's
// events; associative arrays passed by value (#9059); structs with a string member (#9060); a streaming concatenation
// cast to an enumeration; waits on class properties (#9061); <= to a variable; %m in a package; a fork's automatic
// variables (#9062); an enumeration with no base type 2-state (#9063). The references: the values worked out by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sim, diags } from './lang-util.js';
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

test('#8665 $sscanf: %d %s %h %b %c, an x digit, no conversion, an empty string; the plusargs none given', () => {
  assert.deepEqual(run(`module tb;
  initial begin
    int a, b, n; string s, w; bit [7:0] h; logic [3:0] q; byte c;
    n = $sscanf("42", "%d", a); $display("%0d %0d", n, a);
    n = $sscanf("-7,rest of", "%d,%s", a, s); $display("%0d %0d [%s]", n, a, s);
    n = $sscanf("  ff 101", "%h %b", h, b); $display("%0d %0d %0d", n, h, b);
    n = $sscanf("1x", "%b", q); $display("%0d %b", n, q);
    n = $sscanf("abc", "%d", a); $display("%0d", n);
    n = $sscanf("", "%d", a); $display("%0d", n);
    n = $sscanf("Zq", "%c%s", c, w); $display("%0d %0d %s", n, c, w);
    $display("%0d %0d", $test$plusargs("X"), $value$plusargs("T=%s", s));
  end
endmodule
`), ["1 42","2 -7 [rest]","2 255 5","1 001x","0","-1","2 90 q","0 0"]);
});

test('#8665 foreach over two indexes of an associative array of queues, and through a method\'s path', () => {
  assert.deepEqual(run(`module tb;
  typedef int iq_t[$];
  initial begin iq_t all[int]; string o = ""; all[3].push_back(30); all[3].push_back(31); all[1].push_back(10); all[5] = {}; foreach (all[p, i]) o = {o, $sformatf("%0d:%0d=%0d ", p, i, all[p][i])}; $display(o); end
endmodule
`), ["1:0=10 3:0=30 3:1=31 "]);
});

test('#8665 a package\'s class calling its virtual methods: the module\'s class\'s overrides, a pure virtual one too (#9056)', () => {
  assert.deepEqual(run(`package base_p;
  virtual class comp;
    string log = "";
    pure virtual function string name();
    virtual task run(); log = {log, "base-run "}; endtask
    virtual function int size(); return 1; endfunction
    task go(); log = {log, name(), " "}; run(); log = {log, $sformatf("%0d", size())}; endtask
  endclass
endpackage
module tb;
  import base_p::*;
  class mine extends comp;
    function string name(); return "mine"; endfunction
    task run(); log = {log, "mine-run "}; endtask
    function int size(); return 7; endfunction
  endclass
  class sub extends mine; function string name(); return "sub"; endfunction endclass
  initial begin mine a; sub b; a = new; b = new; a.go(); b.go(); $display("%s | %s", a.log, b.log); end
endmodule
`), ["mine mine-run 7 | sub mine-run 7"]);
});

test('#8665 a package\'s class\'s virtual methods overridden by a module\'s class (#9056)', () => {
  assert.deepEqual(run(`package base_p;
  virtual class comp;
    string log = "";
    virtual function string name(); return "comp"; endfunction
    virtual task run(); log = {log, "base-run "}; endtask
    virtual function int size(); return 1; endfunction
    task go(); log = {log, name(), " "}; run(); log = {log, $sformatf("%0d", size())}; endtask
  endclass
endpackage
module tb;
  import base_p::*;
  class mine extends comp;
    function string name(); return "mine"; endfunction
    task run(); log = {log, "mine-run "}; endtask
    function int size(); return 7; endfunction
  endclass
  class sub extends mine; function string name(); return "sub"; endfunction endclass
  initial begin mine a; sub b; a = new; b = new; a.go(); b.go(); $display("%s | %s", a.log, b.log); end
endmodule
`), ["mine mine-run 7 | sub mine-run 7"]);
});

test('#8665 foreach over a string\'s characters, an empty one\'s none', () => {
  assert.deepEqual(run(`module tb;
  initial begin string s = "abc", o = ""; foreach (s[i]) o = {o, $sformatf("%0d%s", i, string'(s[i]))}; s = ""; foreach (s[i]) o = {o, "!"}; $display(o); end
endmodule
`), ["0a1b2c"]);
});

test('#8665 a string replicated a number of times set as it runs, 0 times empty', () => {
  assert.deepEqual(run(`module tb;
  initial begin string d, s = "ab"; int m = 3; d = {m{"-"}}; $display("[%s][%s][%s]", d, {m{s}}, {2{"x"}}); m = 0; d = {m{"-"}}; $display("[%s]", d); end
endmodule
`), ["[---][ababab][xx]","[]"]);
});

test('#8665 a class\'s event: @, ->, through an associative array\'s element, .triggered, another assigned', () => {
  assert.deepEqual(run(`module tb;
  class ev;
    event e;
    int n;
    task waiter(); @e; n++; @e; n++; endtask
    function void fire(); ->e; endfunction
  endclass
  class holder; ev m[string]; endclass
  initial begin
    ev a; holder h; a = new; h = new; h.m["x"] = a;
    fork a.waiter(); join_none
    #1 a.fire(); #1 $display("%0d %0d", a.n, a.e.triggered);
    #1 ->h.m["x"].e; #0 $display("%0d %0d", a.n, a.e.triggered);
    #1 begin event f; a.e = f; end
    $display("%0d", a.e.triggered);
  end
endmodule
`), ["1 0","2 1","0"]);
});

test('#8665 two handles\' events made one by assignment: @ and wait (.triggered) on it', () => {
  assert.deepEqual(run(`module tb;
  class ev; event e; endclass
  initial begin
    ev a, b; string o = "";
    a = new; b = new; a.e = b.e;
    fork
      begin @(a.e); o = {o, $sformatf("A%0t ", $time)}; end
      begin wait (b.e.triggered); o = {o, $sformatf("B%0t ", $time)}; end
    join_none
    #5 ->b.e;
    #1 $display(o);
  end
endmodule
`), ["A5 B5 "]);
});

test('#8665 foreach over an associative array indexed by a class, through the element\'s property', () => {
  assert.deepEqual(run(`package pp;
  class ph;
    typedef bit edges_t[ph];
    edges_t m_pred; int id; function new(int i); id = i; endfunction
    static function string walk(edges_t s);
      string o = "";
      foreach (s[p]) foreach (p.m_pred[q]) o = {o, $sformatf("%0d<%0d ", p.id, q.id)};
      return o;
    endfunction
  endclass
endpackage
module tb;
  import pp::*;
  initial begin
    ph a, b, c; ph::edges_t s;
    a = new(1); b = new(2); c = new(3); b.m_pred[a] = 1; b.m_pred[c] = 1; s[b] = 1;
    $display(ph::walk(s));
  end
endmodule
`), ["2<1 2<3 "]);
});

test('#8665 an associative array passed by value to a function and a task, and returned (#9059)', () => {
  assert.deepEqual(run(`module tb;
  typedef bit set_t[int];
  function automatic int cnt(set_t s); int n = 0; s[100] = 1; foreach (s[k]) n += k; return n; endfunction
  function automatic set_t mk(int a); set_t r; r[a] = 1; r[a + 1] = 1; return r; endfunction
  task automatic tcnt(set_t s, output int n); n = s.num(); endtask
  initial begin set_t a; int t; a[3] = 1; a[4] = 1; tcnt(mk(7), t); $display("%0d %0d %0d %0d", cnt(a), a.num(), cnt(mk(10)), t); end
endmodule
`), ["107 2 121 2"]);
});

test('#8665 $cast into an associative array\'s element', () => {
  assert.deepEqual(run(`package pp;
  virtual class xb; int id; virtual function xb clone(); return this; endfunction endclass
  class xa extends xb; function new(int i); id = i; endfunction endclass
  class gp;
    protected xb m_ext[xb];
    function void add(xb x); m_ext[x] = x; endfunction
    function void copy(gp g);
      foreach (g.m_ext[e]) $cast(m_ext[e], g.m_ext[e].clone());
    endfunction
    function string show(); string o = ""; foreach (m_ext[e_]) begin xb e = e_; o = {o, $sformatf("%0d ", e.id)}; end return o; endfunction
  endclass
endpackage
module tb;
  import pp::*;
  initial begin gp a, b; xa x; a = new; b = new; x = new(5); a.add(x); x = new(6); a.add(x); b.copy(a); $display(b.show()); end
endmodule
`), ["5 6 "]);
});

test('#8665 an associative array of handles of a class declared later by typedef class', () => {
  assert.deepEqual(run(`package pp;
  typedef class xb;
  class gp;
    protected xb m_ext[xb];
    function void add(xb x); m_ext[x] = x; endfunction
    function string show(); string o = ""; foreach (m_ext[e_]) begin xb e = e_; o = {o, $sformatf("%0d ", e.id)}; end return o; endfunction
  endclass
  virtual class xb; int id; endclass
  class xa extends xb; function new(int i); id = i; endfunction endclass
endpackage
module tb;
  import pp::*;
  initial begin gp a; xa x; a = new; x = new(5); a.add(x); x = new(6); a.add(x); $display(a.show()); end
endmodule
`), ["5 6 "]);
});

test('#8665 ?: between a handle and null', () => {
  assert.deepEqual(run(`module tb;
  class xb; int id; endclass
  initial begin : blk
    xb m[xb]; xb a, b, c, d; a = new; a.id = 4; m[a] = a;
    b = m.exists(a) ? m[a] : null; c = 0 ? a : null; d = 1 ? null : a;
    $display("%0d %0d %0d", b.id, c == null, d == null);
  end
endmodule
`), ["4 1 1"]);
});

test('#8665 a struct with a string member: a queue of them, its pattern by position and by name (#9060)', () => {
  assert.deepEqual(run(`module tb;
  typedef struct { string name; bit re; } fn_t;
  initial begin
    fn_t q[$]; q.push_back('{"ab", 1}); q.push_front('{name: "c", re: 0}); q.insert(1, '{"d", 1});
    foreach (q[i]) $display("%s %0d", q[i].name, q[i].re);
  end
endmodule
`), ["c 0","d 1","ab 1"]);
});

test('#8665 a struct with a string member assigned, copied, pushed (#9060)', () => {
  assert.deepEqual(run(`module tb;
  typedef struct { string name; bit re; } fn_t;
  initial begin
    fn_t x, q[$]; x = '{"ab", 1}; $display("%s %0d", x.name, x.re); q.push_back(x); $display("%s", q[0].name);
  end
endmodule
`), ["ab 1","ab"]);
});

test('#8665 a struct with a string member: a copy\'s own text (#9060)', () => {
  assert.deepEqual(run(`module tb;
  typedef struct { string name; bit re; } fn_t;
  initial begin
    fn_t x, y; x.name = "ab"; x.re = 1; y = x; y.name = "cd"; $display("%s %0d %s", x.name, x.re, y.name);
  end
endmodule
`), ["ab 1 cd"]);
});

test('#8665 a struct with a string member: its pattern\'s integral members fitted (#9060)', () => {
  assert.deepEqual(run(`module tb;
  typedef struct { string name; bit re; int n; } fn_t;
  initial begin fn_t x; bit b; int one = 1; x = '{"ab", 1, -3}; $display("%0d", x.re); x = '{"ab", one, one}; b = x.re; $display("%0d %0d %0d %b", x.re, b, x.n, x.re); end
endmodule
`), ["1","1 1 1 1"]);
});

test('#8665 a streaming concatenation cast to an enumeration', () => {
  assert.deepEqual(run(`module tb;
  typedef enum bit [3:0] { A = 1, B = 6, C = 9 } e_t;
  initial begin bit arr[]; e_t e; arr = new[4]; arr[0] = 0; arr[1] = 1; arr[2] = 1; arr[3] = 0; e = e_t'({ << bit { arr }}); $display("%s %0d", e.name(), e); end
endmodule
`), ["B 6"]);
});

test('#8665 an enumeration\'s methods in a loop: forever with break', () => {
  assert.deepEqual(run(`module tb;
  typedef enum bit [1:0] { I, W, E, F } sev_t;
  int cnt[sev_t];
  function void reset(); sev_t s; s = s.first(); forever begin cnt[s] = 0; if (s == s.last()) begin break; end s = s.next(); end endfunction
  initial begin reset(); $display("%0d", cnt.num()); end
endmodule
`), ["4"]);
});

test('#8665 forever ended by break', () => {
  assert.deepEqual(run(`module tb;
  typedef enum bit [1:0] { I, W, E, F } sev_t;
  initial begin
    sev_t s; int n = 0;
    s = s.first(); $display("%0d %0d %0d", s, s.last(), s.next());
    forever begin n++; if (n == 3) break; end
    $display("n %0d", n);
    s = s.first(); forever begin if (s == s.last()) break; s = s.next(); n++; end
    $display("n %0d", n);
  end
endmodule
`), ["0 3 1","n 3","n 6"]);
});

test('#8665 %m in a package\'s function: the package\'s name and its own', () => {
  assert.deepEqual(run(`package pp;
  function string where(); string s; $swrite(s, "%m"); return s; endfunction
endpackage
module tb;
  function string here(); string s; $swrite(s, "%m"); return s; endfunction
  initial begin string s; $swrite(s, "%m"); $display("%s|%s|%s", pp::where(), here(), s); end
endmodule
`), ["pp::where|tb|tb"]);
});

test('#8665 wait on a class\'s queue, its static property, @ of its property: woken by their writes (#9061)', () => {
  assert.deepEqual(run(`module tb;
  class hop;
    int q[$]; static int s; int n;
    task get(output int v); wait (q.size() != 0); v = q.pop_front(); endtask
    task waits(); wait (s == 3); n = 1; @(n); n = 7; endtask
  endclass
  initial begin
    hop h; int v; string o = ""; h = new;
    fork
      begin h.get(v); o = {o, $sformatf("got%0d@%0t ", v, $time)}; end
      begin h.waits(); o = {o, $sformatf("w%0d@%0t ", h.n, $time)}; end
    join_none
    #5 h.q.push_back(42); #5 hop::s = 3; #5 h.n = 2; #1 $display(o);
  end
endmodule
`), ["got42@5 w7@15 "]);
});

test('#8665 <= to a variable: written in the NBA region, after #0', () => {
  assert.deepEqual(run(`module tb;
  task automatic nba_wait(); static int nba, next_nba; next_nba++; nba <= next_nba; @(nba); endtask
  initial begin int x; string o = ""; x = 1; x <= 2; o = {o, $sformatf("%0d ", x)}; #0 o = {o, $sformatf("%0d ", x)}; nba_wait(); nba_wait(); #1 $display(o, $time); end
endmodule
`), ["1 1                    1"]);
});

test('#8665 a fork\'s automatic variable: its own each run, initialized when the fork starts (#9062)', () => {
  assert.deepEqual(run(`module tb;
  initial begin
    int k; string o = "";
    for (k = 0; k < 3; k++) fork automatic int j = k; begin #1 o = {o, $sformatf("%0d ", j)}; end join_none
    #2 $display(o);
  end
endmodule
`), ["0 1 2 "]);
});

test('#8665 an enumeration with no base type starts as 0 (#9063)', () => {
  assert.deepEqual(run(`module tb;
  typedef enum { U = 0, D = 1, S = 2 } st_t;
  st_t g;
  initial begin st_t v; $display("%0d %0d %0d", g, v, g < S); end
endmodule
`), ["0 0 1"]);
});

test('#8665 warnings: none for a package\'s function writing its variable, nor for wait (0); a module\'s function writing a signal still warned', () => {
  // (a package's variables are SystemVerilog's static variables, UVM's uvm_top; wait (0) waits for ever on purpose)
  const text = `package p;
  class r; endclass
  r cur;
  function r bump(); cur = new; return cur; endfunction
endpackage
module tb; import p::*; reg g; function f(input a); begin g = a; f = a; end endfunction
  initial begin r x; x = bump(); g = f(1); wait (0); end
endmodule
`;
  assert.deepEqual(diags({ 't.sv': text }).map(d => `${d.severity} ${d.line}: ${d.message}`), ["warning 6: function assigns signal 'g'"]);
});

test('#8665 a fork\'s automatic variable in a Verilog file: SystemVerilog\'s, warned', () => {
  const v = 'module tb; integer k; initial for (k = 0; k < 3; k = k + 1) fork automatic int j = k; #1 $display(j); join_none endmodule\n';
  assert.deepEqual(hdlCheck({ path: 't.v', sources: [{ path: 't.v', text: v }] }).diags.map(d => `${d.severity} ${d.line}: ${d.message}`),
    ["warning 1: SystemVerilog construct 'int' in a Verilog file: rename it .sv"]);
});
